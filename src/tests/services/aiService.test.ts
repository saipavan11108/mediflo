import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  askMediFlow,
  clearAIMemoryCache,
  explainRiskAlert,
  explainTransferProposal,
  generateDailyBriefing,
} from '../../services/aiService';
import type { AIExplanationPayload, CompactMedicineContext, RiskAlert, TransferProposal } from '../../types';
import { AppError } from '../../utils/errors';

const sampleAlert: RiskAlert = {
  id: 'alt_med-x_fac-a',
  type: 'stockout',
  facilityId: 'fac-a',
  facilityName: 'Northgate General Hospital',
  facilityCode: 'A',
  medicineId: 'med-x',
  medicineName: 'Medicine X (Amoxicillin-Clavulanate 625mg)',
  medicineAlias: 'MED-X',
  category: 'Antibiotic',
  unit: 'packs',
  riskLevel: 'critical',
  currentStock: 5,
  averageDailyDemand: 1.25,
  daysUntilStockout: 4.0,
  projectedStockoutDate: '2026-12-12',
  trend: 'stable',
  unitsAtExpiryRisk: 0,
  nearestExpiryDate: '2027-04-05',
  candidateTransferCount: 1,
  summaryLine: '5 packs left (4.0 d)',
};

const sampleContext: CompactMedicineContext = {
  medicineAlias: 'MED-X',
  medicineName: 'Medicine X (Amoxicillin-Clavulanate 625mg)',
  unit: 'packs',
  facilities: [
    {
      code: 'A',
      name: 'Northgate General Hospital',
      currentStock: 5,
      avgDailyDemand: 1.25,
      trend: 'stable',
      daysUntilStockout: 4.0,
      riskLevel: 'critical',
      unitsAtExpiryRisk: 0,
      nearestExpiryDate: '2027-04-05',
    },
    {
      code: 'B',
      name: 'Mercy Regional Medical Center',
      currentStock: 100,
      avgDailyDemand: 1.4,
      trend: 'stable',
      daysUntilStockout: 71.4,
      riskLevel: 'low',
      unitsAtExpiryRisk: 22,
      nearestExpiryDate: '2027-01-01',
    },
  ],
  candidateTransfers: [
    {
      id: 'trf_med-x_fac-b_to_fac-a',
      from: 'Mercy Regional Medical Center',
      to: 'Northgate General Hospital',
      quantity: 22,
      transitHours: 2.5,
      expiryUnitsSaved: 22,
      donorStockAfter: 78,
      donorSafetyBuffer: 40,
      recipientDaysBefore: 4.0,
      recipientDaysAfter: 21.6,
      status: 'pending',
    },
  ],
  procurements: [],
};

const sampleProposal: TransferProposal = {
  id: 'trf_med-x_fac-b_to_fac-a',
  medicineId: 'med-x',
  medicineName: 'Medicine X (Amoxicillin-Clavulanate 625mg)',
  medicineAlias: 'MED-X',
  unit: 'packs',
  fromFacilityId: 'fac-b',
  fromFacilityName: 'Mercy Regional Medical Center',
  toFacilityId: 'fac-a',
  toFacilityName: 'Northgate General Hospital',
  quantity: 22,
  batches: [
    {
      batchId: 'bat-mx-b1',
      batchNumber: 'AMX-26B1',
      quantity: 22,
      expiryDate: '2027-01-01',
      daysRemainingOnArrival: 23,
    },
  ],
  distanceKm: 42,
  transitHours: 2.5,
  transitDays: 1,
  estimatedCostUsd: 65,
  recipientDaysBefore: 4.0,
  recipientDaysAfter: 21.6,
  donorStockBefore: 100,
  donorStockAfter: 78,
  donorSafetyBufferUnits: 40,
  expiryUnitsSaved: 22,
  priorityScore: 95,
  status: 'pending',
};

const validPayload: AIExplanationPayload = {
  summary:
    'Northgate General Hospital has 5 packs of MED-X remaining (4.0 days coverage at 1.25 packs/day).',
  rootCauses: ['Low on-hand inventory at Facility A (5 packs) relative to steady demand.'],
  affectedFacilities: ['Northgate General Hospital (A)', 'Mercy Regional Medical Center (B)'],
  recommendedActions: [
    {
      rank: 1,
      action: 'Approve transfer of 22 packs of MED-X from Facility B to Facility A.',
      expectedImpact: 'Extends coverage from 4.0d to 21.6d and saves 22 expiring packs.',
      ownerRole: 'Supply Manager',
    },
  ],
  confidence: 'high',
  caveats: ['Simulated data only; recommendations require human approval.'],
};

const noSleep = async () => {};

describe('aiService (/services/aiService)', () => {
  beforeEach(() => {
    clearAIMemoryCache();
    window.localStorage.clear();
  });

  it('returns validated Gemini explanation and writes to Firestore cache', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: validPayload }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const getCacheMock = vi.fn().mockResolvedValue(null);
    const saveCacheMock = vi.fn().mockResolvedValue(undefined);
    const usageMock = vi.fn().mockResolvedValue(1);

    const result = await explainRiskAlert(sampleAlert, sampleContext, {
      isLiveAuth: true,
      deps: {
        fetchFn: fetchMock,
        getCacheFn: getCacheMock,
        saveCacheFn: saveCacheMock,
        incrementUsageFn: usageMock,
        sleepFn: noSleep,
        bypassThrottle: true,
      },
    });

    expect(result.source).toBe('gemini');
    expect(result.summary).toContain('5 packs');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(saveCacheMock).toHaveBeenCalledTimes(1);

    // Second identical call returns cached result without touching network
    const cached = await explainRiskAlert(sampleAlert, sampleContext, {
      deps: { fetchFn: fetchMock, sleepFn: noSleep, bypassThrottle: true },
    });
    expect(cached.source).toBe('cache');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns remote Firestore cache hit without calling Gemini API', async () => {
    const fetchMock = vi.fn();
    const getCacheMock = vi.fn().mockResolvedValue({
      ...validPayload,
      cacheKey: 'alert_cached',
      source: 'cache',
      generatedAtIso: '2026-12-08T10:00:00.000Z',
    });

    const result = await explainRiskAlert(sampleAlert, sampleContext, {
      isLiveAuth: true,
      deps: {
        fetchFn: fetchMock,
        getCacheFn: getCacheMock,
        sleepFn: noSleep,
        bypassThrottle: true,
      },
    });

    expect(result.source).toBe('cache');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('retries with backoff and falls back deterministically on malformed JSON', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response('{ not-valid-json', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    const result = await explainRiskAlert(sampleAlert, sampleContext, {
      deps: {
        fetchFn: fetchMock,
        sleepFn: noSleep,
        maxRetries: 3,
        bypassThrottle: true,
      },
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.source).toBe('fallback');
    expect(result.fallbackReason).toBeTruthy();
    expect(result.summary).toContain('MED-X');
    expect(result.recommendedActions.length).toBeGreaterThan(0);
  });

  it('falls back deterministically when Gemini response times out', async () => {
    const fetchMock = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });

    const result = await explainTransferProposal(sampleProposal, {
      deps: {
        fetchFn: fetchMock,
        timeoutMs: 15,
        maxRetries: 2,
        sleepFn: noSleep,
        bypassThrottle: true,
      },
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.source).toBe('fallback');
    expect(result.summary).toContain('22 packs');
  });

  it('validates Ask MediFlow question length and falls back cleanly when server returns 503', async () => {
    await expect(askMediFlow('hi', [sampleContext])).rejects.toBeInstanceOf(AppError);

    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ error: 'API unavailable', code: 'AI_UNAVAILABLE' }), {
          status: 503,
        }),
    );

    const answer = await askMediFlow('Which facilities are at risk for Medicine X?', [
      sampleContext,
    ], {
      deps: {
        fetchFn: fetchMock,
        maxRetries: 1,
        sleepFn: noSleep,
        bypassThrottle: true,
      },
    });

    expect(answer.source).toBe('fallback');
    expect(answer.summary).toContain('MED-X');
  });

  it('enforces per-user daily usage cap and serves fallback instead of hitting network', async () => {
    const fetchMock = vi.fn();
    const today = new Date().toISOString().slice(0, 10);
    window.localStorage.setItem(
      'mediflow_ai_usage_v1',
      JSON.stringify({ dateKey: today, count: 40 }),
    );

    const briefing = await generateDailyBriefing({
      referenceDate: '2026-12-08',
      alerts: [sampleAlert],
      pendingTransfers: [sampleProposal],
      totalExpiryUnits: 22,
      totalExpiryValueUsd: 319,
      pendingPoCount: 2,
      pendingPoValueUsd: 1200,
      deps: { fetchFn: fetchMock, dailyCap: 40, sleepFn: noSleep, bypassThrottle: true },
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(briefing.source).toBe('fallback');
    expect(briefing.fallbackReason).toContain('40');
  });

  it('produces clean fallback outputs when no medicine matches or no pending transfers exist', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
    const nominalAlert: RiskAlert = {
      ...sampleAlert,
      id: 'alt_nom',
      riskLevel: 'low',
      daysUntilStockout: 45,
      averageDailyDemand: 0,
      candidateTransferCount: 0,
    };
    const emptyCtx: CompactMedicineContext = {
      ...sampleContext,
      facilities: [{ ...sampleContext.facilities[0], riskLevel: 'low', unitsAtExpiryRisk: 0 }],
      candidateTransfers: [],
      procurements: [],
    };
    const res = await explainRiskAlert(nominalAlert, emptyCtx, {
      deps: { fetchFn: fetchMock, maxRetries: 1, sleepFn: noSleep, bypassThrottle: true },
    });
    expect(res.source).toBe('fallback');
    expect(res.confidence).toBe('low');

    const genericAsk = await askMediFlow('Show overall warehouse summary please', [emptyCtx], {
      deps: { fetchFn: fetchMock, maxRetries: 1, sleepFn: noSleep, bypassThrottle: true },
    });
    expect(genericAsk.source).toBe('fallback');
    expect(genericAsk.confidence).toBe('low');

    const emptyBrief = await generateDailyBriefing({
      referenceDate: '2026-12-08',
      alerts: [nominalAlert],
      pendingTransfers: [],
      totalExpiryUnits: 0,
      totalExpiryValueUsd: 0,
      pendingPoCount: 0,
      pendingPoValueUsd: 0,
      deps: { fetchFn: fetchMock, maxRetries: 1, sleepFn: noSleep, bypassThrottle: true },
    });
    expect(emptyBrief.source).toBe('fallback');
    expect(emptyBrief.recommendedActions).toHaveLength(1);
  });
});
