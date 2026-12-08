import { describe, expect, it } from 'vitest';
import { planProcurement } from '../../domain/procurement';
import type { ForecastResult } from '../../types';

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
    historyDaysUsed: 60,
    residualStdDev: 0,
    hasInsufficientData: false,
  };
}

describe('planProcurement (/domain/procurement)', () => {
  it('computes reorder quantity accounting for lead time, safety stock, and order cycle', () => {
    // Demand 2/day, leadTime 7d (14), safety 14d (28) => ROP = 42, target = 42 + 60 = 102
    const po = planProcurement(10, flatForecast(2), 7, 14, {
      facilityId: 'fac-a',
      medicineId: 'med-x',
      unitCostUsd: 10,
      orderCycleDays: 30,
      referenceDate: '2026-12-08',
    });

    expect(po.reorderPointUnits).toBe(42);
    expect(po.reorderQuantity).toBe(92);
    expect(po.reorderByDate).toBe('2026-12-08');
    expect(po.urgency).toBe('critical');
    expect(po.estimatedCostUsd).toBe(920);
  });

  it('subtracts incoming redistribution transfer units from reorder quantity', () => {
    const withoutTransfer = planProcurement(10, flatForecast(2), 7, 14, {
      incomingTransferUnits: 0,
      referenceDate: '2026-12-08',
    });
    const withTransfer = planProcurement(10, flatForecast(2), 7, 14, {
      incomingTransferUnits: 25,
      referenceDate: '2026-12-08',
    });
    expect(withTransfer.reorderQuantity).toBe(withoutTransfer.reorderQuantity - 25);

    // Large transfer lifts stock above ROP -> zero order required
    const covered = planProcurement(10, flatForecast(2), 7, 14, {
      incomingTransferUnits: 50,
      referenceDate: '2026-12-08',
    });
    expect(covered.reorderQuantity).toBe(0);
    expect(covered.urgency).toBe('low');
  });

  it('handles zero consumption and negative stock safely', () => {
    const zero = planProcurement(15, flatForecast(0), 7, 14);
    expect(zero.reorderQuantity).toBe(0);
    expect(zero.reorderByDate).toBeNull();
    expect(zero.urgency).toBe('low');

    const negative = planProcurement(-8, flatForecast(2), 5, 10, { orderCycleDays: 30 });
    expect(negative.currentStock).toBe(0);
    expect(negative.reorderQuantity).toBe(90);
    expect(negative.urgency).toBe('critical');

    const atRop = planProcurement(42, flatForecast(2), 7, 14, { referenceDate: '2026-12-08' });
    expect(atRop.reorderQuantity).toBe(60);

    const healthySoon = planProcurement(62, flatForecast(2), 7, 14, { referenceDate: '2026-12-08' });
    expect(healthySoon.reorderQuantity).toBe(0);
    expect(healthySoon.reorderByDate).toBe('2026-12-18');
  });
});
