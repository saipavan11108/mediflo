import type {
  Batch,
  ExpiryAction,
  ExpiryRiskAssessment,
  ForecastResult,
  RiskLevel,
} from '../types';
import {
  EXPIRY_DISCOUNT_THRESHOLD_DAYS,
  EXPIRY_WARNING_DAYS,
  MIN_USABLE_DAYS_ON_ARRIVAL,
  SIMULATED_REFERENCE_DATE,
} from '../utils/constants';
import { diffDays, isValidIsoDate } from '../utils/date';
import { roundTo } from '../utils/sanitize';

/**
 * Resolve total forecasted demand over the first `days` calendar days from the reference date.
 * Uses explicit daily forecast entries first, then extrapolates with average daily demand.
 *
 * @param forecast Demand forecast output.
 * @param dayNumber 1-based day index.
 * @returns Predicted demand on that specific day.
 */
function demandOnDay(forecast: ForecastResult, dayNumber: number): number {
  if (dayNumber <= 0) {
    return 0;
  }
  const index = dayNumber - 1;
  if (index < forecast.dailyForecast.length) {
    return Math.max(0, forecast.dailyForecast[index].predicted);
  }
  return Math.max(0, forecast.averageDailyDemand);
}

/**
 * Determine recommended expiry disposition action and risk level for a batch.
 *
 * @param daysUntilExpiry Signed days until batch expiry (`<= 0` means already expired).
 * @param unitsAtRisk Estimated units that will remain unconsumed on expiry date.
 * @param totalUnits Total units currently in the batch.
 * @returns Tuple of recommended action and risk severity.
 */
function classifyExpiryAction(
  daysUntilExpiry: number,
  unitsAtRisk: number,
  totalUnits: number,
): { action: ExpiryAction; riskLevel: RiskLevel } {
  if (daysUntilExpiry <= 0) {
    return { action: 'discard', riskLevel: 'critical' };
  }

  if (unitsAtRisk <= 0.01) {
    if (daysUntilExpiry <= EXPIRY_DISCOUNT_THRESHOLD_DAYS) {
      return { action: 'use_first', riskLevel: 'medium' };
    }
    if (daysUntilExpiry <= EXPIRY_WARNING_DAYS) {
      return { action: 'use_first', riskLevel: 'low' };
    }
    return { action: 'use_first', riskLevel: 'low' };
  }

  const ratioAtRisk = totalUnits > 0 ? unitsAtRisk / totalUnits : 0;

  if (daysUntilExpiry <= MIN_USABLE_DAYS_ON_ARRIVAL) {
    return { action: 'discount_return', riskLevel: 'critical' };
  }
  if (daysUntilExpiry <= EXPIRY_DISCOUNT_THRESHOLD_DAYS) {
    return { action: 'discount_return', riskLevel: 'high' };
  }
  if (daysUntilExpiry <= EXPIRY_WARNING_DAYS) {
    return {
      action: 'redistribute',
      riskLevel: ratioAtRisk >= 0.35 || daysUntilExpiry <= 30 ? 'high' : 'medium',
    };
  }
  return {
    action: 'redistribute',
    riskLevel: ratioAtRisk >= 0.5 ? 'medium' : 'low',
  };
}

/**
 * Assess expiry and wastage risk across batches of a single medicine at one facility
 * using strict FEFO (First Expiry, First Out) daily depletion simulation.
 *
 * Batches already expired (`daysUntilExpiry <= 0`) are never dispensed to meet demand and
 * are immediately flagged for `discard`.
 *
 * @param batches All batches for a facility-medicine pair.
 * @param forecast Forecasted daily demand from {@link forecastDemand}.
 * @param referenceDate Reference anchor ISO date (YYYY-MM-DD).
 * @returns Array of {@link ExpiryRiskAssessment} sorted earliest-expiry first.
 */
export function assessExpiryRisk(
  batches: readonly Batch[],
  forecast: ForecastResult,
  referenceDate: string = SIMULATED_REFERENCE_DATE,
): ExpiryRiskAssessment[] {
  const refDate = isValidIsoDate(referenceDate) ? referenceDate : SIMULATED_REFERENCE_DATE;

  const sanitized = batches
    .filter((b) => b && Number.isFinite(b.quantity) && b.quantity > 0 && isValidIsoDate(b.expiryDate))
    .map((b) => ({
      batch: b,
      quantity: Math.max(0, b.quantity),
      daysUntilExpiry: diffDays(refDate, b.expiryDate),
    }))
    .sort((a, b) => {
      if (a.daysUntilExpiry !== b.daysUntilExpiry) {
        return a.daysUntilExpiry - b.daysUntilExpiry;
      }
      return a.batch.id.localeCompare(b.batch.id);
    });

  if (sanitized.length === 0) {
    return [];
  }

  const remainingByIndex = sanitized.map((entry) => entry.quantity);
  const consumedByIndex = sanitized.map(() => 0);

  const maxValidDay = sanitized.reduce(
    (max, entry) => (entry.daysUntilExpiry > max ? entry.daysUntilExpiry : max),
    0,
  );
  // Cap simulation at 365 days; beyond that assume steady consumption via algebraic remainder
  const simulatedDays = Math.min(365, Math.max(0, maxValidDay));
  const avgDemand = Math.max(0, forecast.averageDailyDemand);

  for (let day = 1; day <= simulatedDays; day += 1) {
    let demandLeft = demandOnDay(forecast, day);
    if (demandLeft <= 0) {
      continue;
    }
    for (let i = 0; i < sanitized.length && demandLeft > 0; i += 1) {
      if (sanitized[i].daysUntilExpiry < day || remainingByIndex[i] <= 0) {
        continue;
      }
      const take = Math.min(remainingByIndex[i], demandLeft);
      remainingByIndex[i] -= take;
      consumedByIndex[i] += take;
      demandLeft -= take;
    }
  }

  // Handle long-dated batches expiring beyond 365 days deterministically
  if (maxValidDay > simulatedDays && avgDemand > 0) {
    let cursorDay = simulatedDays;
    for (let i = 0; i < sanitized.length; i += 1) {
      const expiryDay = sanitized[i].daysUntilExpiry;
      if (expiryDay <= simulatedDays || remainingByIndex[i] <= 0) {
        continue;
      }
      const extraDays = Math.max(0, expiryDay - cursorDay);
      const capacity = extraDays * avgDemand;
      const take = Math.min(remainingByIndex[i], capacity);
      remainingByIndex[i] -= take;
      consumedByIndex[i] += take;
      cursorDay += avgDemand > 0 ? take / avgDemand : 0;
    }
  }

  return sanitized.map((entry, idx) => {
    const isExpired = entry.daysUntilExpiry <= 0;
    const consumed = isExpired ? 0 : roundTo(consumedByIndex[idx], 1);
    const atRisk = isExpired ? roundTo(entry.quantity, 1) : roundTo(Math.max(0, entry.quantity - consumedByIndex[idx]), 1);
    const unitCost = Math.max(0, Number.isFinite(entry.batch.unitCostUsd) ? entry.batch.unitCostUsd : 0);
    const { action, riskLevel } = classifyExpiryAction(entry.daysUntilExpiry, atRisk, entry.quantity);

    return {
      batchId: entry.batch.id,
      batchNumber: entry.batch.batchNumber,
      facilityId: entry.batch.facilityId,
      medicineId: entry.batch.medicineId,
      expiryDate: entry.batch.expiryDate,
      daysUntilExpiry: entry.daysUntilExpiry,
      totalUnits: roundTo(entry.quantity, 1),
      unitsConsumedBeforeExpiry: consumed,
      unitsAtRisk: atRisk,
      valueAtRiskUsd: roundTo(atRisk * unitCost, 2),
      recommendedAction: action,
      riskLevel,
    };
  });
}
