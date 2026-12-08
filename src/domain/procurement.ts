import type { ForecastResult, ProcurementRecommendation, RiskLevel } from '../types';
import {
  CRITICAL_DAYS_THRESHOLD,
  HIGH_DAYS_THRESHOLD,
  MEDIUM_DAYS_THRESHOLD,
  PROCUREMENT_ORDER_CYCLE_DAYS,
  SAFETY_STOCK_DAYS,
  SIMULATED_REFERENCE_DATE,
} from '../utils/constants';
import { addDays, isValidIsoDate } from '../utils/date';
import { roundTo } from '../utils/sanitize';

/** Optional metadata passed to {@link planProcurement}. */
export interface ProcurementOptions {
  facilityId?: string;
  facilityName?: string;
  medicineId?: string;
  medicineName?: string;
  medicineAlias?: string;
  unit?: string;
  incomingTransferUnits?: number;
  unitCostUsd?: number;
  orderCycleDays?: number;
  referenceDate?: string;
}

/**
 * Sum expected demand across `days` using explicit daily forecast points where available.
 *
 * @param forecast Demand forecast.
 * @param days Horizon in days.
 * @returns Expected total demand.
 */
function expectedDemandOverDays(forecast: ForecastResult, days: number): number {
  const safeDays = Math.max(0, Math.trunc(days));
  let sum = 0;
  for (let i = 0; i < safeDays; i += 1) {
    sum +=
      i < forecast.dailyForecast.length
        ? Math.max(0, forecast.dailyForecast[i].predicted)
        : Math.max(0, forecast.averageDailyDemand);
  }
  return sum;
}

/**
 * Classify procurement urgency from days remaining until the reorder point is breached.
 *
 * @param daysUntilReorderPoint Signed days until net inventory reaches reorder point.
 * @param reorderQuantity Computed reorder quantity (0 implies no urgent order).
 * @returns Four-tier RiskLevel urgency.
 */
function classifyProcurementUrgency(
  daysUntilReorderPoint: number,
  reorderQuantity: number,
): RiskLevel {
  if (reorderQuantity <= 0 || !Number.isFinite(daysUntilReorderPoint)) {
    return 'low';
  }
  if (daysUntilReorderPoint <= 0 || daysUntilReorderPoint <= CRITICAL_DAYS_THRESHOLD - 3) {
    return 'critical';
  }
  if (daysUntilReorderPoint <= HIGH_DAYS_THRESHOLD) {
    return 'high';
  }
  if (daysUntilReorderPoint <= MEDIUM_DAYS_THRESHOLD) {
    return 'medium';
  }
  return 'low';
}

/**
 * Compute deterministic purchase order quantity, reorder-by date, and urgency
 * using forecasted consumption, supplier lead time, safety stock buffer, and
 * approved/pending incoming redistribution transfers.
 *
 * @param stock Current usable stock on hand (negative values clamped to 0).
 * @param forecast Forecasted demand from {@link forecastDemand}.
 * @param leadTimeDays Supplier delivery lead time in calendar days.
 * @param safetyStockDays Desired safety buffer in days of demand.
 * @param options Optional identifiers, incoming transfer units, and unit cost.
 * @returns Deterministic {@link ProcurementRecommendation}.
 */
export function planProcurement(
  stock: number,
  forecast: ForecastResult,
  leadTimeDays: number,
  safetyStockDays: number = SAFETY_STOCK_DAYS,
  options: ProcurementOptions = {},
): ProcurementRecommendation {
  const safeStock = Math.max(0, Number.isFinite(stock) ? stock : 0);
  const safeIncoming = Math.max(
    0,
    Number.isFinite(options.incomingTransferUnits) ? (options.incomingTransferUnits ?? 0) : 0,
  );
  const safeLeadTime = Math.max(0, Math.trunc(Number.isFinite(leadTimeDays) ? leadTimeDays : 0));
  const safeSafetyDays = Math.max(
    0,
    Math.trunc(Number.isFinite(safetyStockDays) ? safetyStockDays : SAFETY_STOCK_DAYS),
  );
  const cycleDays = Math.max(
    7,
    Math.trunc(options.orderCycleDays ?? PROCUREMENT_ORDER_CYCLE_DAYS),
  );
  const unitCost = Math.max(0, Number.isFinite(options.unitCostUsd) ? (options.unitCostUsd ?? 0) : 0);
  const refDate =
    options.referenceDate && isValidIsoDate(options.referenceDate)
      ? options.referenceDate
      : SIMULATED_REFERENCE_DATE;

  const avgDemand = Math.max(0, Number.isFinite(forecast.averageDailyDemand) ? forecast.averageDailyDemand : 0);
  const facilityId = options.facilityId ?? '';
  const medicineId = options.medicineId ?? '';
  const id = `po_${medicineId || 'med'}_${facilityId || 'fac'}`;

  if (avgDemand <= 0) {
    return {
      id,
      facilityId,
      facilityName: options.facilityName ?? facilityId,
      medicineId,
      medicineName: options.medicineName ?? medicineId,
      medicineAlias: options.medicineAlias ?? medicineId,
      unit: options.unit ?? 'units',
      currentStock: roundTo(safeStock, 1),
      incomingTransferUnits: roundTo(safeIncoming, 1),
      averageDailyDemand: 0,
      leadTimeDays: safeLeadTime,
      safetyStockDays: safeSafetyDays,
      reorderPointUnits: 0,
      netAvailableAfterLeadTime: roundTo(safeStock + safeIncoming, 1),
      reorderQuantity: 0,
      reorderByDate: null,
      urgency: 'low',
      estimatedCostUsd: 0,
      status: 'pending',
    };
  }

  const demandDuringLeadTime = expectedDemandOverDays(forecast, safeLeadTime);
  const safetyBufferUnits = avgDemand * safeSafetyDays;
  const reorderPointUnits = Math.ceil(demandDuringLeadTime + safetyBufferUnits);
  const inventoryPosition = safeStock + safeIncoming;
  const netAvailableAfterLeadTime = roundTo(inventoryPosition - demandDuringLeadTime, 1);

  // Order-up-to target covers lead time + safety buffer + review cycle
  const targetMaxUnits = Math.ceil(
    demandDuringLeadTime + safetyBufferUnits + avgDemand * cycleDays,
  );
  const reorderQuantity =
    inventoryPosition <= reorderPointUnits ? Math.max(0, Math.ceil(targetMaxUnits - inventoryPosition)) : 0;

  const bufferAboveRop = inventoryPosition - reorderPointUnits;
  const daysUntilReorderPoint = bufferAboveRop / avgDemand;

  const reorderByDate =
    reorderQuantity > 0
      ? daysUntilReorderPoint <= 0
        ? refDate
        : addDays(refDate, Math.floor(daysUntilReorderPoint))
      : daysUntilReorderPoint <= 60
        ? addDays(refDate, Math.floor(daysUntilReorderPoint))
        : null;

  const urgency = classifyProcurementUrgency(daysUntilReorderPoint, reorderQuantity);

  return {
    id,
    facilityId,
    facilityName: options.facilityName ?? facilityId,
    medicineId,
    medicineName: options.medicineName ?? medicineId,
    medicineAlias: options.medicineAlias ?? medicineId,
    unit: options.unit ?? 'units',
    currentStock: roundTo(safeStock, 1),
    incomingTransferUnits: roundTo(safeIncoming, 1),
    averageDailyDemand: roundTo(avgDemand, 2),
    leadTimeDays: safeLeadTime,
    safetyStockDays: safeSafetyDays,
    reorderPointUnits,
    netAvailableAfterLeadTime,
    reorderQuantity,
    reorderByDate,
    urgency,
    estimatedCostUsd: roundTo(reorderQuantity * unitCost, 2),
    status: 'pending',
  };
}
