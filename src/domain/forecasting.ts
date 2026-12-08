import type { ConsumptionRecord, ForecastPoint, ForecastResult, TrendLabel } from '../types';
import {
  CONFIDENCE_Z_95,
  FORECAST_HORIZON_DAYS,
  MIN_RELIABLE_HISTORY_DAYS,
  MIN_SEASONAL_HISTORY_DAYS,
  SIMULATED_REFERENCE_DATE,
  SMOOTHING_ALPHA,
  SMOOTHING_BETA,
  SMOOTHING_GAMMA,
  TREND_SLOPE_THRESHOLD,
  WEEKLY_SEASONALITY_PERIOD,
} from '../utils/constants';
import { addDays, diffDays, getDayOfWeek, isValidIsoDate } from '../utils/date';
import { roundTo } from '../utils/sanitize';

interface NormalizedPoint {
  date: string;
  units: number;
}

/**
 * Normalize raw consumption history into a contiguous daily UTC series sorted chronologically.
 * Aggregates duplicate dates, clamps negative quantities to zero, and fills missing gap days
 * with zero dispersion (or omits invalid dates cleanly).
 *
 * @param history Raw daily consumption records.
 * @returns Sorted, gap-filled daily series.
 */
function normalizeHistory(history: readonly ConsumptionRecord[]): NormalizedPoint[] {
  const byDate = new Map<string, number>();

  for (const record of history) {
    if (!record || !isValidIsoDate(record.date)) {
      continue;
    }
    const rawUnits = Number.isFinite(record.unitsDispensed) ? record.unitsDispensed : 0;
    const clamped = Math.max(0, rawUnits);
    byDate.set(record.date, (byDate.get(record.date) ?? 0) + clamped);
  }

  const dates = Array.from(byDate.keys()).sort();
  if (dates.length === 0) {
    return [];
  }

  const startDate = dates[0];
  const endDate = dates[dates.length - 1];
  const spanDays = Math.min(365, Math.max(0, diffDays(startDate, endDate)));
  const normalized: NormalizedPoint[] = [];

  for (let i = 0; i <= spanDays; i += 1) {
    const currentDate = addDays(startDate, i);
    normalized.push({
      date: currentDate,
      units: byDate.get(currentDate) ?? 0,
    });
  }

  return normalized;
}

/**
 * Compute ordinary least-squares slope (units per day) to classify trend robustly.
 *
 * @param values Ordered numeric observations.
 * @returns Slope in units/day.
 */
function computeLinearSlope(values: readonly number[]): number {
  const n = values.length;
  if (n < 2) {
    return 0;
  }
  const meanX = (n - 1) / 2;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    sumY += values[i];
  }
  const meanY = sumY / n;

  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = i - meanX;
    numerator += dx * (values[i] - meanY);
    denominator += dx * dx;
  }

  return denominator === 0 ? 0 : numerator / denominator;
}

/**
 * Classify demand trend relative to average level.
 *
 * @param slopePerDay Linear or damped trend slope (units/day).
 * @param baselineLevel Mean daily consumption level.
 * @returns Trend label: rising, stable, or falling.
 */
function classifyTrend(slopePerDay: number, baselineLevel: number): TrendLabel {
  if (baselineLevel <= 0.0001) {
    return 'stable';
  }
  const relativeSlope = slopePerDay / baselineLevel;
  if (relativeSlope > TREND_SLOPE_THRESHOLD) {
    return 'rising';
  }
  if (relativeSlope < -TREND_SLOPE_THRESHOLD) {
    return 'falling';
  }
  return 'stable';
}

/**
 * Compute initial normalized 7-day multiplicative seasonal indices keyed by UTC day-of-week.
 * Bounded to [0.55, 1.55] so sparse series cannot explode forecasts.
 *
 * @param series Contiguous daily consumption series.
 * @param overallMean Overall positive mean of the series.
 * @returns Seven-element array indexed by day-of-week (0=Sun..6=Sat).
 */
function initializeWeeklySeasonality(
  series: readonly NormalizedPoint[],
  overallMean: number,
): number[] {
  const neutral = Array<number>(WEEKLY_SEASONALITY_PERIOD).fill(1);
  if (series.length < MIN_SEASONAL_HISTORY_DAYS || overallMean <= 0) {
    return neutral;
  }

  const sums = Array<number>(WEEKLY_SEASONALITY_PERIOD).fill(0);
  const counts = Array<number>(WEEKLY_SEASONALITY_PERIOD).fill(0);

  for (const point of series) {
    const dow = getDayOfWeek(point.date);
    sums[dow] += point.units;
    counts[dow] += 1;
  }

  const raw = sums.map((sum, dow) => {
    if (counts[dow] === 0) {
      return 1;
    }
    const factor = sum / counts[dow] / overallMean;
    return Math.min(1.55, Math.max(0.55, factor));
  });

  const factorMean = raw.reduce((acc, v) => acc + v, 0) / WEEKLY_SEASONALITY_PERIOD;
  return factorMean > 0 ? raw.map((v) => v / factorMean) : neutral;
}

/**
 * Forecast daily medicine demand using Holt-Winters double exponential smoothing
 * with damped weekly (7-day) seasonality adjustment and residual-based 95% confidence bands.
 *
 * Handles edge cases deterministically:
 * - Empty history -> zero daily forecast with `hasInsufficientData: true`.
 * - Zero consumption across history -> flat zero forecast, `stable` trend.
 * - Tiny histories (< 14 days) -> falls back to neutral seasonal indices (1.0).
 * - Negative / NaN values -> clamped to 0.
 *
 * @param history Historical daily consumption records for a facility-medicine pair.
 * @param horizonDays Number of future days to project (defaults to 30, clamped 1..180).
 * @param referenceDate Optional anchor ISO date when history is empty.
 * @returns Deterministic {@link ForecastResult} containing daily points, confidence bounds, and trend.
 */
export function forecastDemand(
  history: readonly ConsumptionRecord[],
  horizonDays: number = FORECAST_HORIZON_DAYS,
  referenceDate: string = SIMULATED_REFERENCE_DATE,
): ForecastResult {
  const safeHorizon = Math.min(180, Math.max(1, Math.trunc(Number.isFinite(horizonDays) ? horizonDays : FORECAST_HORIZON_DAYS)));
  const safeRefDate = isValidIsoDate(referenceDate) ? referenceDate : SIMULATED_REFERENCE_DATE;
  const series = normalizeHistory(history);

  if (series.length === 0) {
    const emptyForecast: ForecastPoint[] = Array.from({ length: safeHorizon }, (_, idx) => ({
      date: addDays(safeRefDate, idx + 1),
      dayIndex: idx + 1,
      predicted: 0,
      lower: 0,
      upper: 0,
      seasonalFactor: 1,
    }));
    return {
      dailyForecast: emptyForecast,
      averageDailyDemand: 0,
      trend: 'stable',
      trendSlopePerDay: 0,
      historyDaysUsed: 0,
      residualStdDev: 0,
      hasInsufficientData: true,
    };
  }

  const values = series.map((p) => p.units);
  const totalUnits = values.reduce((acc, v) => acc + v, 0);
  const overallMean = totalUnits / values.length;
  const lastDate = series[series.length - 1].date;

  if (totalUnits === 0) {
    const zeroForecast: ForecastPoint[] = Array.from({ length: safeHorizon }, (_, idx) => ({
      date: addDays(lastDate, idx + 1),
      dayIndex: idx + 1,
      predicted: 0,
      lower: 0,
      upper: 0,
      seasonalFactor: 1,
    }));
    return {
      dailyForecast: zeroForecast,
      averageDailyDemand: 0,
      trend: 'stable',
      trendSlopePerDay: 0,
      historyDaysUsed: series.length,
      residualStdDev: 0,
      hasInsufficientData: series.length < MIN_RELIABLE_HISTORY_DAYS,
    };
  }

  const useSeasonality = series.length >= MIN_SEASONAL_HISTORY_DAYS;
  const seasonal = initializeWeeklySeasonality(series, overallMean);

  // Initialize level from first week average (or available points)
  const initWindow = Math.min(WEEKLY_SEASONALITY_PERIOD, series.length);
  let level = values.slice(0, initWindow).reduce((a, b) => a + b, 0) / initWindow;
  let trend =
    series.length >= MIN_RELIABLE_HISTORY_DAYS
      ? computeLinearSlope(values.slice(0, Math.min(28, series.length))) * 0.5
      : 0;

  const residuals: number[] = [];
  const dampingPhi = 0.88;

  for (let i = 0; i < series.length; i += 1) {
    const point = series[i];
    const dow = getDayOfWeek(point.date);
    const sPrev = useSeasonality ? seasonal[dow] : 1;
    const fitted = Math.max(0, (level + trend) * sPrev);

    if (i >= initWindow) {
      residuals.push(point.units - fitted);
    }

    const deseasonalized = sPrev > 0 ? point.units / sPrev : point.units;
    const prevLevel = level;
    level = SMOOTHING_ALPHA * deseasonalized + (1 - SMOOTHING_ALPHA) * (prevLevel + trend);
    level = Math.max(0, level);
    trend = SMOOTHING_BETA * (level - prevLevel) + (1 - SMOOTHING_BETA) * trend * dampingPhi;

    if (useSeasonality && level > 0.05) {
      const updatedSeason =
        SMOOTHING_GAMMA * (point.units / level) + (1 - SMOOTHING_GAMMA) * sPrev;
      seasonal[dow] = Math.min(1.55, Math.max(0.55, updatedSeason));
    }
  }

  // Re-normalize seasonal indices to average 1.0 so total expected volume stays unbiased
  if (useSeasonality) {
    const meanSeason = seasonal.reduce((a, b) => a + b, 0) / WEEKLY_SEASONALITY_PERIOD;
    if (meanSeason > 0) {
      for (let d = 0; d < WEEKLY_SEASONALITY_PERIOD; d += 1) {
        seasonal[d] /= meanSeason;
      }
    }
  }

  const residualVariance =
    residuals.length > 1
      ? residuals.reduce((acc, r) => acc + r * r, 0) / (residuals.length - 1)
      : Math.pow(overallMean * 0.15, 2);
  const residualStdDev = Math.sqrt(Math.max(0, residualVariance));

  // Evaluate overall recent slope (last 30 days) for interpretable trend labeling
  const recentSlice = values.slice(-Math.min(30, values.length));
  const recentSlope = computeLinearSlope(recentSlice);
  const trendLabel = classifyTrend(recentSlope, Math.max(level, overallMean));

  const dailyForecast: ForecastPoint[] = [];
  let sumPredicted = 0;
  let dampedSum = 0;

  for (let step = 1; step <= safeHorizon; step += 1) {
    dampedSum += Math.pow(dampingPhi, step);
    const date = addDays(lastDate, step);
    const dow = getDayOfWeek(date);
    const sFactor = useSeasonality ? seasonal[dow] : 1;
    const baseLevel = Math.max(0, level + dampedSum * trend);
    const predicted = Math.max(0, baseLevel * sFactor);
    // Uncertainty widens sub-linearly with forecast horizon
    const horizonError = residualStdDev * Math.sqrt(1 + 0.08 * (step - 1));
    const margin = CONFIDENCE_Z_95 * horizonError;

    const point: ForecastPoint = {
      date,
      dayIndex: step,
      predicted: roundTo(predicted, 3),
      lower: roundTo(Math.max(0, predicted - margin), 3),
      upper: roundTo(predicted + margin, 3),
      seasonalFactor: roundTo(sFactor, 3),
    };
    dailyForecast.push(point);
    sumPredicted += predicted;
  }

  return {
    dailyForecast,
    averageDailyDemand: roundTo(sumPredicted / safeHorizon, 3),
    trend: trendLabel,
    trendSlopePerDay: roundTo(recentSlope, 4),
    historyDaysUsed: series.length,
    residualStdDev: roundTo(residualStdDev, 3),
    hasInsufficientData: series.length < MIN_RELIABLE_HISTORY_DAYS,
  };
}
