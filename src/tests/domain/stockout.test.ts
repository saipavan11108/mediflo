import { describe, expect, it } from 'vitest';
import { createSeedDataset } from '../../data/seedData';
import { forecastDemand } from '../../domain/forecasting';
import { classifyStockoutRisk, predictStockout } from '../../domain/stockout';
import type { ForecastResult } from '../../types';

function makeFlatForecast(dailyUnits: number, days = 30): ForecastResult {
  return {
    dailyForecast: Array.from({ length: days }, (_, i) => ({
      date: `2026-12-${String(9 + i).padStart(2, '0')}`,
      dayIndex: i + 1,
      predicted: dailyUnits,
      lower: Math.max(0, dailyUnits - 0.5),
      upper: dailyUnits + 0.5,
      seasonalFactor: 1,
    })),
    averageDailyDemand: dailyUnits,
    trend: 'stable',
    trendSlopePerDay: 0,
    historyDaysUsed: 90,
    residualStdDev: 0.2,
    hasInsufficientData: false,
  };
}

describe('predictStockout (/domain/stockout)', () => {
  it('predicts the exact Medicine X scenario: Facility A (5 units) runs out in ~4 days (Critical)', () => {
    const seed = createSeedDataset('2026-12-08');
    const facABatches = seed.batches.filter(
      (b) => b.facilityId === 'fac-a' && b.medicineId === 'med-x',
    );
    const totalStock = facABatches.reduce((s, b) => s + b.quantity, 0);
    expect(totalStock).toBe(5);

    const history = seed.consumption.filter(
      (c) => c.facilityId === 'fac-a' && c.medicineId === 'med-x',
    );
    expect(history).toHaveLength(90);

    const forecast = forecastDemand(history, 30, seed.referenceDate);
    const prediction = predictStockout(totalStock, forecast, {
      facilityId: 'fac-a',
      medicineId: 'med-x',
      referenceDate: seed.referenceDate,
    });

    expect(prediction.daysUntilStockout).toBeGreaterThanOrEqual(3.5);
    expect(prediction.daysUntilStockout).toBeLessThanOrEqual(4.6);
    expect(prediction.riskLevel).toBe('critical');
    expect(prediction.projectedStockoutDate).not.toBeNull();
  });

  it('verifies mandated seed stock totals for Medicine X, Y, and Z', () => {
    const seed = createSeedDataset('2026-12-08');
    const sumStock = (facId: string, medId: string) =>
      seed.batches
        .filter((b) => b.facilityId === facId && b.medicineId === medId)
        .reduce((sum, b) => sum + b.quantity, 0);

    expect(sumStock('fac-a', 'med-x')).toBe(5);
    expect(sumStock('fac-b', 'med-x')).toBe(100);
    expect(sumStock('fac-c', 'med-x')).toBe(20);

    expect(sumStock('fac-a', 'med-y')).toBe(80);
    expect(sumStock('fac-b', 'med-y')).toBe(10);
    expect(sumStock('fac-c', 'med-y')).toBe(15);

    expect(sumStock('fac-a', 'med-z')).toBe(20);
    expect(sumStock('fac-b', 'med-z')).toBe(15);
    expect(sumStock('fac-c', 'med-z')).toBe(120);
  });

  it('classifies boundary thresholds accurately (<=5 Critical, <=10 High, <=21 Medium, >21 Low)', () => {
    expect(classifyStockoutRisk(0)).toBe('critical');
    expect(classifyStockoutRisk(5)).toBe('critical');
    expect(classifyStockoutRisk(5.1)).toBe('high');
    expect(classifyStockoutRisk(10)).toBe('high');
    expect(classifyStockoutRisk(10.1)).toBe('medium');
    expect(classifyStockoutRisk(21)).toBe('medium');
    expect(classifyStockoutRisk(21.1)).toBe('low');
    expect(classifyStockoutRisk(Number.POSITIVE_INFINITY)).toBe('low');
  });

  it('returns Infinity days and Low risk when forecasted consumption is zero', () => {
    const zeroForecast = makeFlatForecast(0, 10);
    const pred = predictStockout(50, zeroForecast, { referenceDate: '2026-12-08' });
    expect(pred.daysUntilStockout).toBe(Number.POSITIVE_INFINITY);
    expect(pred.projectedStockoutDate).toBeNull();
    expect(pred.riskLevel).toBe('low');
  });

  it('clamps negative stock input to zero and flags hadNegativeStockInput', () => {
    const fc = makeFlatForecast(2, 10);
    const pred = predictStockout(-12, fc, { referenceDate: '2026-12-08' });
    expect(pred.currentStock).toBe(0);
    expect(pred.daysUntilStockout).toBe(0);
    expect(pred.hadNegativeStockInput).toBe(true);
    expect(pred.riskLevel).toBe('critical');
  });

  it('extrapolates beyond the explicit forecast horizon cleanly', () => {
    const fc = makeFlatForecast(2, 10);
    const pred = predictStockout(60, fc, { referenceDate: '2026-12-08' });
    expect(pred.daysUntilStockout).toBe(30);
    expect(pred.riskLevel).toBe('low');
  });
});
