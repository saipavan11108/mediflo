import type { ForecastResult, RiskLevel, StockoutPrediction } from '../types';
import {
  CRITICAL_DAYS_THRESHOLD,
  HIGH_DAYS_THRESHOLD,
  MEDIUM_DAYS_THRESHOLD,
  SIMULATED_REFERENCE_DATE,
} from '../utils/constants';
import { addDays, isValidIsoDate } from '../utils/date';
import { roundTo } from '../utils/sanitize';

/**
 * Map days-until-stockout to the mandated four-tier risk level.
 * - Critical: `<= 5` days
 * - High: `<= 10` days
 * - Medium: `<= 21` days
 * - Low: `> 21` days (or Infinity when zero demand)
 *
 * @param daysUntilStockout Projected days of stock remaining.
 * @returns RiskLevel classification.
 */
export function classifyStockoutRisk(daysUntilStockout: number): RiskLevel {
  if (!Number.isFinite(daysUntilStockout)) {
    return 'low';
  }
  if (daysUntilStockout <= CRITICAL_DAYS_THRESHOLD) {
    return 'critical';
  }
  if (daysUntilStockout <= HIGH_DAYS_THRESHOLD) {
    return 'high';
  }
  if (daysUntilStockout <= MEDIUM_DAYS_THRESHOLD) {
    return 'medium';
  }
  return 'low';
}

/**
 * Predict when a facility will run out of a medicine by walking daily forecasted demand
 * sequentially, extrapolating beyond the explicit horizon using average daily demand.
 *
 * Edge cases:
 * - Negative stock input -> clamped to 0, marked `hadNegativeStockInput: true`, 0 days (`critical`).
 * - Zero demand across forecast -> `daysUntilStockout = Infinity`, `projectedStockoutDate = null`, `low`.
 * - Empty forecast array -> falls back to `averageDailyDemand`.
 *
 * @param currentStock Total usable (non-expired) units on hand.
 * @param forecast Output from {@link forecastDemand}.
 * @param options Identifiers and reference date.
 * @returns Deterministic {@link StockoutPrediction}.
 */
export function predictStockout(
  currentStock: number,
  forecast: ForecastResult,
  options: {
    facilityId?: string;
    medicineId?: string;
    referenceDate?: string;
  } = {},
): StockoutPrediction {
  const facilityId = options.facilityId ?? '';
  const medicineId = options.medicineId ?? '';
  const refDate =
    options.referenceDate && isValidIsoDate(options.referenceDate)
      ? options.referenceDate
      : SIMULATED_REFERENCE_DATE;

  const numericStock = Number.isFinite(currentStock) ? currentStock : 0;
  const hadNegativeStockInput = numericStock < 0;
  const usableStock = Math.max(0, numericStock);

  const avgDemand = Math.max(0, Number.isFinite(forecast.averageDailyDemand) ? forecast.averageDailyDemand : 0);
  const daily = forecast.dailyForecast;

  if (usableStock === 0) {
    const zeroCurve = daily.map((pt) => ({ date: pt.date, projectedStock: 0 }));
    return {
      facilityId,
      medicineId,
      currentStock: 0,
      daysUntilStockout: 0,
      projectedStockoutDate: refDate,
      riskLevel: avgDemand > 0 || hadNegativeStockInput ? 'critical' : 'high',
      averageDailyDemand: roundTo(avgDemand, 2),
      depletionCurve: zeroCurve,
      hadNegativeStockInput,
    };
  }

  let remaining = usableStock;
  let daysElapsed = 0;
  let depleted = false;
  const depletionCurve: { date: string; projectedStock: number }[] = [];

  for (const point of daily) {
    const demand = Math.max(0, Number.isFinite(point.predicted) ? point.predicted : 0);
    if (!depleted) {
      if (demand > 0 && remaining <= demand) {
        const fraction = remaining / demand;
        daysElapsed += fraction;
        remaining = 0;
        depleted = true;
      } else {
        remaining -= demand;
        daysElapsed += 1;
      }
    }
    depletionCurve.push({
      date: point.date,
      projectedStock: roundTo(Math.max(0, remaining), 2),
    });
  }

  let daysUntilStockout: number;
  if (depleted) {
    daysUntilStockout = roundTo(daysElapsed, 1);
  } else if (avgDemand > 0) {
    daysUntilStockout = roundTo(daily.length + remaining / avgDemand, 1);
  } else {
    daysUntilStockout = Number.POSITIVE_INFINITY;
  }

  const projectedStockoutDate = Number.isFinite(daysUntilStockout)
    ? addDays(refDate, Math.round(daysUntilStockout))
    : null;

  return {
    facilityId,
    medicineId,
    currentStock: roundTo(usableStock, 2),
    daysUntilStockout,
    projectedStockoutDate,
    riskLevel: classifyStockoutRisk(daysUntilStockout),
    averageDailyDemand: roundTo(avgDemand, 2),
    depletionCurve,
    hadNegativeStockInput,
  };
}
