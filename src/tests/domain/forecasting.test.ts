import { describe, expect, it } from 'vitest';
import { forecastDemand } from '../../domain/forecasting';
import type { ConsumptionRecord } from '../../types';
import { addDays, getDayOfWeek } from '../../utils/date';

function buildSeries(
  days: number,
  fn: (dayIndex: number, date: string, dow: number) => number,
  startDate = '2026-09-10',
): ConsumptionRecord[] {
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(startDate, i);
    return {
      date,
      facilityId: 'fac-a',
      medicineId: 'med-x',
      unitsDispensed: fn(i, date, getDayOfWeek(date)),
    };
  });
}

describe('forecastDemand (/domain/forecasting)', () => {
  it('forecasts accurately on a flat constant series with stable trend', () => {
    const history = buildSeries(60, () => 10);
    const result = forecastDemand(history, 14);
    expect(result.dailyForecast).toHaveLength(14);
    expect(result.averageDailyDemand).toBeCloseTo(10, 1);
    expect(result.trend).toBe('stable');
    expect(result.hasInsufficientData).toBe(false);
    for (const pt of result.dailyForecast) {
      expect(pt.predicted).toBeCloseTo(10, 1);
      expect(pt.lower).toBeLessThanOrEqual(pt.predicted);
      expect(pt.upper).toBeGreaterThanOrEqual(pt.predicted);
    }
  });

  it('captures weekly seasonality where weekdays exceed weekends', () => {
    const history = buildSeries(56, (_i, _d, dow) => (dow === 0 || dow === 6 ? 4 : 12));
    const result = forecastDemand(history, 14);
    const weekdayPreds = result.dailyForecast.filter((p) => {
      const dow = getDayOfWeek(p.date);
      return dow !== 0 && dow !== 6;
    });
    const weekendPreds = result.dailyForecast.filter((p) => {
      const dow = getDayOfWeek(p.date);
      return dow === 0 || dow === 6;
    });
    const avgWeekday = weekdayPreds.reduce((s, p) => s + p.predicted, 0) / weekdayPreds.length;
    const avgWeekend = weekendPreds.reduce((s, p) => s + p.predicted, 0) / weekendPreds.length;
    expect(avgWeekday).toBeGreaterThan(avgWeekend * 1.4);
  });

  it('classifies rising and falling trends accurately', () => {
    const rising = buildSeries(45, (i) => 5 + i * 0.4);
    const falling = buildSeries(45, (i) => Math.max(1, 30 - i * 0.5));
    expect(forecastDemand(rising, 10).trend).toBe('rising');
    expect(forecastDemand(falling, 10).trend).toBe('falling');
  });

  it('handles empty history gracefully with insufficient data flag', () => {
    const result = forecastDemand([], 7, '2026-12-08');
    expect(result.dailyForecast).toHaveLength(7);
    expect(result.averageDailyDemand).toBe(0);
    expect(result.trend).toBe('stable');
    expect(result.hasInsufficientData).toBe(true);
    expect(result.dailyForecast[0].date).toBe('2026-12-09');
  });

  it('handles zero consumption series without NaN or negative values', () => {
    const zeros = buildSeries(30, () => 0);
    const result = forecastDemand(zeros, 10);
    expect(result.averageDailyDemand).toBe(0);
    expect(result.trend).toBe('stable');
    expect(result.dailyForecast.every((p) => p.predicted === 0 && p.lower === 0 && p.upper === 0)).toBe(true);
  });

  it('handles tiny histories (< 7 days) and clamps negative values to zero', () => {
    const tiny: ConsumptionRecord[] = [
      { date: '2026-12-06', facilityId: 'fac-a', medicineId: 'med-x', unitsDispensed: -5 },
      { date: '2026-12-07', facilityId: 'fac-a', medicineId: 'med-x', unitsDispensed: 4 },
      { date: '2026-12-08', facilityId: 'fac-a', medicineId: 'med-x', unitsDispensed: 6 },
    ];
    const result = forecastDemand(tiny, 5);
    expect(result.hasInsufficientData).toBe(true);
    expect(result.averageDailyDemand).toBeGreaterThan(0);
    expect(result.dailyForecast.every((p) => p.predicted >= 0 && p.seasonalFactor === 1)).toBe(true);
  });

  it('aggregates duplicate dates and ignores invalid date strings', () => {
    const messy: ConsumptionRecord[] = [
      { date: 'not-a-date', facilityId: 'fac-a', medicineId: 'med-x', unitsDispensed: 99 },
      { date: '2026-12-07', facilityId: 'fac-a', medicineId: 'med-x', unitsDispensed: 3 },
      { date: '2026-12-07', facilityId: 'fac-a', medicineId: 'med-x', unitsDispensed: 5 },
      { date: '2026-12-08', facilityId: 'fac-a', medicineId: 'med-x', unitsDispensed: 8 },
    ];
    const result = forecastDemand(messy, 4);
    expect(result.historyDaysUsed).toBe(2);
    expect(result.averageDailyDemand).toBeCloseTo(8, 1);
  });
});
