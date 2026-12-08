import { describe, expect, it } from 'vitest';
import { createSeedDataset } from '../../data/seedData';
import {
  assessExpiryRisk,
  facilityMedicineKey,
  forecastDemand,
  matchRedistribution,
  predictStockout,
} from '../../domain';
import type { Batch, Facility, ForecastResult, Medicine, TransportRoute } from '../../types';

function runSeedMatching() {
  const seed = createSeedDataset('2026-12-08');
  const forecasts = new Map<string, ForecastResult>();
  const stockouts = [];
  const expiryRisks = [];

  for (const fac of seed.facilities) {
    for (const med of seed.medicines) {
      const key = facilityMedicineKey(fac.id, med.id);
      const hist = seed.consumption.filter(
        (c) => c.facilityId === fac.id && c.medicineId === med.id,
      );
      const fc = forecastDemand(hist, 30, seed.referenceDate);
      forecasts.set(key, fc);
      const bList = seed.batches.filter(
        (b) => b.facilityId === fac.id && b.medicineId === med.id,
      );
      const usable = bList
        .filter((b) => b.expiryDate > seed.referenceDate)
        .reduce((s, b) => s + b.quantity, 0);
      stockouts.push(
        predictStockout(usable, fc, {
          facilityId: fac.id,
          medicineId: med.id,
          referenceDate: seed.referenceDate,
        }),
      );
      expiryRisks.push(...assessExpiryRisk(bList, fc, seed.referenceDate));
    }
  }

  return matchRedistribution({
    facilities: seed.facilities,
    medicines: seed.medicines,
    batches: seed.batches,
    stockouts,
    expiryRisks,
    forecasts,
    transportMatrix: seed.transportMatrix,
    referenceDate: seed.referenceDate,
  });
}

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

const twoFacilities: Facility[] = [
  {
    id: 'fac-a',
    code: 'A',
    name: 'Facility A',
    shortName: 'A',
    region: 'North',
    type: 'general_hospital',
    bedCount: 200,
    coldChainCapable: true,
  },
  {
    id: 'fac-b',
    code: 'B',
    name: 'Facility B',
    shortName: 'B',
    region: 'South',
    type: 'regional_medical',
    bedCount: 200,
    coldChainCapable: true,
  },
];

const sampleMed: Medicine = {
  id: 'med-1',
  aliasCode: 'M1',
  name: 'Sample Med',
  genericName: 'Generic',
  category: 'Antibiotic',
  unit: 'packs',
  unitCostUsd: 10,
  leadTimeDays: 7,
  safetyStockDays: 14,
  coldChainRequired: false,
  minTransferQty: 5,
  maxTransferQty: 100,
};

describe('matchRedistribution (/domain/redistribution)', () => {
  it('matches Facility B surplus (near-expiry batch AMX-26B1) to Facility A for Medicine X', () => {
    const proposals = runSeedMatching();
    const medX = proposals.find(
      (p) => p.medicineId === 'med-x' && p.fromFacilityId === 'fac-b' && p.toFacilityId === 'fac-a',
    );
    expect(medX).toBeDefined();
    expect(medX!.quantity).toBeGreaterThanOrEqual(18);
    expect(medX!.batches[0].batchNumber).toBe('AMX-26B1');
    expect(medX!.expiryUnitsSaved).toBeGreaterThan(0);
    expect(medX!.donorStockAfter).toBeGreaterThanOrEqual(medX!.donorSafetyBufferUnits);
    expect(medX!.recipientDaysAfter).toBeGreaterThan(medX!.recipientDaysBefore);
  });

  it('never leaves any donor facility below its protected demand + safety buffer', () => {
    const proposals = runSeedMatching();
    expect(proposals.length).toBeGreaterThan(0);
    for (const proposal of proposals) {
      expect(proposal.donorStockAfter).toBeGreaterThanOrEqual(proposal.donorSafetyBufferUnits);
    }
  });

  it('excludes batches that would be expired or have < 7 usable days left on arrival', () => {
    const batches: Batch[] = [
      {
        id: 'a1',
        batchNumber: 'A1',
        facilityId: 'fac-a',
        medicineId: 'med-1',
        quantity: 2,
        expiryDate: '2027-04-01',
        receivedDate: '2026-11-01',
        unitCostUsd: 10,
      },
      {
        id: 'b-too-soon',
        batchNumber: 'SOON',
        facilityId: 'fac-b',
        medicineId: 'med-1',
        quantity: 100,
        expiryDate: '2026-12-14', // 6 days left, minus 2 days transit = 4 days (< 7)
        receivedDate: '2026-01-01',
        unitCostUsd: 10,
      },
    ];
    const routes: TransportRoute[] = [
      {
        fromFacilityId: 'fac-b',
        toFacilityId: 'fac-a',
        distanceKm: 400,
        transitHours: 48,
        estimatedCostUsd: 150,
        coldChainSupported: true,
      },
    ];
    const forecasts = new Map([
      [facilityMedicineKey('fac-a', 'med-1'), flatForecast(2)],
      [facilityMedicineKey('fac-b', 'med-1'), flatForecast(1)],
    ]);
    const stockouts = [
      predictStockout(2, forecasts.get(facilityMedicineKey('fac-a', 'med-1'))!, {
        facilityId: 'fac-a',
        medicineId: 'med-1',
        referenceDate: '2026-12-08',
      }),
      predictStockout(100, forecasts.get(facilityMedicineKey('fac-b', 'med-1'))!, {
        facilityId: 'fac-b',
        medicineId: 'med-1',
        referenceDate: '2026-12-08',
      }),
    ];

    const proposals = matchRedistribution({
      facilities: twoFacilities,
      medicines: [sampleMed],
      batches,
      stockouts,
      expiryRisks: [],
      forecasts,
      transportMatrix: routes,
      referenceDate: '2026-12-08',
    });
    expect(proposals).toHaveLength(0);
  });

  it('respects cold-chain route restrictions and missing transport links', () => {
    const coldMed: Medicine = { ...sampleMed, coldChainRequired: true };
    const batches: Batch[] = [
      {
        id: 'a1',
        batchNumber: 'A1',
        facilityId: 'fac-a',
        medicineId: 'med-1',
        quantity: 2,
        expiryDate: '2027-05-01',
        receivedDate: '2026-11-01',
        unitCostUsd: 10,
      },
      {
        id: 'b1',
        batchNumber: 'B1',
        facilityId: 'fac-b',
        medicineId: 'med-1',
        quantity: 120,
        expiryDate: '2027-05-01',
        receivedDate: '2026-11-01',
        unitCostUsd: 10,
      },
    ];
    const ambientRoute: TransportRoute[] = [
      {
        fromFacilityId: 'fac-b',
        toFacilityId: 'fac-a',
        distanceKm: 20,
        transitHours: 1,
        estimatedCostUsd: 40,
        coldChainSupported: false,
      },
    ];
    const forecasts = new Map([
      [facilityMedicineKey('fac-a', 'med-1'), flatForecast(2)],
      [facilityMedicineKey('fac-b', 'med-1'), flatForecast(1)],
    ]);
    const stockouts = [
      predictStockout(2, flatForecast(2), { facilityId: 'fac-a', medicineId: 'med-1' }),
      predictStockout(120, flatForecast(1), { facilityId: 'fac-b', medicineId: 'med-1' }),
    ];

    const proposals = matchRedistribution({
      facilities: twoFacilities,
      medicines: [coldMed],
      batches,
      stockouts,
      expiryRisks: [],
      forecasts,
      transportMatrix: ambientRoute,
      referenceDate: '2026-12-08',
    });
    expect(proposals).toHaveLength(0);
  });

  it('returns empty for single facility, no surplus anywhere, or all facilities short', () => {
    expect(
      matchRedistribution({
        facilities: [twoFacilities[0]],
        medicines: [sampleMed],
        batches: [],
        stockouts: [],
        expiryRisks: [],
        forecasts: new Map(),
        transportMatrix: [],
      }),
    ).toEqual([]);

    const shortBatches: Batch[] = [
      {
        id: 'a1',
        batchNumber: 'A1',
        facilityId: 'fac-a',
        medicineId: 'med-1',
        quantity: 5,
        expiryDate: '2027-05-01',
        receivedDate: '2026-11-01',
        unitCostUsd: 10,
      },
      {
        id: 'b1',
        batchNumber: 'B1',
        facilityId: 'fac-b',
        medicineId: 'med-1',
        quantity: 8,
        expiryDate: '2027-05-01',
        receivedDate: '2026-11-01',
        unitCostUsd: 10,
      },
    ];
    const forecasts = new Map([
      [facilityMedicineKey('fac-a', 'med-1'), flatForecast(3)],
      [facilityMedicineKey('fac-b', 'med-1'), flatForecast(3)],
    ]);
    const stockouts = [
      predictStockout(5, flatForecast(3), { facilityId: 'fac-a', medicineId: 'med-1' }),
      predictStockout(8, flatForecast(3), { facilityId: 'fac-b', medicineId: 'med-1' }),
    ];
    const routes: TransportRoute[] = [
      {
        fromFacilityId: 'fac-b',
        toFacilityId: 'fac-a',
        distanceKm: 20,
        transitHours: 1,
        estimatedCostUsd: 40,
        coldChainSupported: true,
      },
    ];

    expect(
      matchRedistribution({
        facilities: twoFacilities,
        medicines: [sampleMed],
        batches: shortBatches,
        stockouts,
        expiryRisks: [],
        forecasts,
        transportMatrix: routes,
        referenceDate: '2026-12-08',
      }),
    ).toEqual([]);
  });
});
