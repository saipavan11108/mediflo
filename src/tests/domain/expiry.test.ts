import { describe, expect, it } from 'vitest';
import { createSeedDataset } from '../../data/seedData';
import { assessExpiryRisk } from '../../domain/expiry';
import { forecastDemand } from '../../domain/forecasting';
import type { Batch, ForecastResult } from '../../types';

function flatForecast(daily: number): ForecastResult {
  return {
    dailyForecast: Array.from({ length: 30 }, (_, i) => ({
      date: `2026-12-${String(9 + i).padStart(2, '0')}`,
      dayIndex: i + 1,
      predicted: daily,
      lower: daily,
      upper: daily,
      seasonalFactor: 1,
    })),
    averageDailyDemand: daily,
    trend: 'stable',
    trendSlopePerDay: 0,
    historyDaysUsed: 30,
    residualStdDev: 0,
    hasInsufficientData: false,
  };
}

describe('assessExpiryRisk (/domain/expiry)', () => {
  it('consumes earliest-expiring batch first (strict FEFO ordering)', () => {
    const batches: Batch[] = [
      {
        id: 'b-late',
        batchNumber: 'LATE',
        facilityId: 'fac-b',
        medicineId: 'med-x',
        quantity: 30,
        expiryDate: '2027-03-08', // 90d
        receivedDate: '2026-11-01',
        unitCostUsd: 10,
      },
      {
        id: 'b-early',
        batchNumber: 'EARLY',
        facilityId: 'fac-b',
        medicineId: 'med-x',
        quantity: 20,
        expiryDate: '2026-12-18', // 10d
        receivedDate: '2026-09-01',
        unitCostUsd: 10,
      },
    ];

    // Demand 1 unit/day -> over 10 days only 10 of EARLY consumed, 10 at risk!
    const result = assessExpiryRisk(batches, flatForecast(1), '2026-12-08');
    expect(result[0].batchId).toBe('b-early');
    expect(result[0].unitsConsumedBeforeExpiry).toBe(10);
    expect(result[0].unitsAtRisk).toBe(10);
    expect(result[0].recommendedAction).toBe('discount_return');

    expect(result[1].batchId).toBe('b-late');
    expect(result[1].unitsConsumedBeforeExpiry).toBe(30);
    expect(result[1].unitsAtRisk).toBe(0);
    expect(result[1].recommendedAction).toBe('use_first');
  });

  it('flags already-expired batches for discard and never dispenses them', () => {
    const batches: Batch[] = [
      {
        id: 'b-exp',
        batchNumber: 'OLD',
        facilityId: 'fac-b',
        medicineId: 'med-epi',
        quantity: 5,
        expiryDate: '2026-12-05', // -3 days
        receivedDate: '2025-12-05',
        unitCostUsd: 50,
      },
      {
        id: 'b-fresh',
        batchNumber: 'NEW',
        facilityId: 'fac-b',
        medicineId: 'med-epi',
        quantity: 10,
        expiryDate: '2027-01-17', // 40 days
        receivedDate: '2026-11-01',
        unitCostUsd: 50,
      },
    ];

    const res = assessExpiryRisk(batches, flatForecast(1), '2026-12-08');
    expect(res[0].batchId).toBe('b-exp');
    expect(res[0].unitsConsumedBeforeExpiry).toBe(0);
    expect(res[0].unitsAtRisk).toBe(5);
    expect(res[0].valueAtRiskUsd).toBe(250);
    expect(res[0].recommendedAction).toBe('discard');
    expect(res[0].riskLevel).toBe('critical');
    expect(res[1].unitsConsumedBeforeExpiry).toBe(10);
  });

  it('detects expiring Medicine X units at Facility B in the seed scenario', () => {
    const seed = createSeedDataset('2026-12-08');
    const facBBatches = seed.batches.filter(
      (b) => b.facilityId === 'fac-b' && b.medicineId === 'med-x',
    );
    const history = seed.consumption.filter(
      (c) => c.facilityId === 'fac-b' && c.medicineId === 'med-x',
    );
    const fc = forecastDemand(history, 30, seed.referenceDate);
    const res = assessExpiryRisk(facBBatches, fc, seed.referenceDate);
    const nearExpiry = res.find((r) => r.batchNumber === 'AMX-26B1');

    expect(nearExpiry).toBeDefined();
    expect(nearExpiry!.unitsAtRisk).toBeGreaterThan(15);
    expect(nearExpiry!.recommendedAction).toBe('redistribute');
  });

  it('marks all units at risk under zero consumption and returns empty for no batches', () => {
    expect(assessExpiryRisk([], flatForecast(2), '2026-12-08')).toEqual([]);
    const single: Batch[] = [
      {
        id: 'b1',
        batchNumber: 'ZERO',
        facilityId: 'fac-a',
        medicineId: 'med-x',
        quantity: 12,
        expiryDate: '2027-01-12',
        receivedDate: '2026-10-01',
        unitCostUsd: 8,
      },
    ];
    const res = assessExpiryRisk(single, flatForecast(0), '2026-12-08');
    expect(res[0].unitsConsumedBeforeExpiry).toBe(0);
    expect(res[0].unitsAtRisk).toBe(12);
    expect(res[0].recommendedAction).toBe('redistribute');
  });

  it('handles long-dated (>365 days) and imminent (<=7 days) batches cleanly', () => {
    const batches: Batch[] = [
      {
        id: 'b-soon',
        batchNumber: 'IMMINENT',
        facilityId: 'fac-a',
        medicineId: 'med-x',
        quantity: 20,
        expiryDate: '2026-12-13', // 5 days
        receivedDate: '2026-01-01',
        unitCostUsd: 10,
      },
      {
        id: 'b-far',
        batchNumber: 'LONG',
        facilityId: 'fac-a',
        medicineId: 'med-x',
        quantity: 450,
        expiryDate: '2028-04-01', // > 365 days
        receivedDate: '2026-12-01',
        unitCostUsd: 10,
      },
    ];
    const res = assessExpiryRisk(batches, flatForecast(1), '2026-12-08');
    expect(res[0].recommendedAction).toBe('discount_return');
    expect(res[0].riskLevel).toBe('critical');
    expect(res[1].unitsConsumedBeforeExpiry).toBeGreaterThan(360);
    expect(res[1].unitsAtRisk).toBe(0);
  });
});
