import { useMemo } from 'react';
import {
  assessExpiryRisk,
  facilityMedicineKey,
  forecastDemand,
  matchRedistribution,
  planProcurement,
  predictStockout,
} from '../domain';
import type {
  Batch,
  CompactMedicineContext,
  ConsumptionRecord,
  DecisionRecord,
  ExpiryRiskAssessment,
  Facility,
  ForecastResult,
  Medicine,
  ProcurementRecommendation,
  RiskAlert,
  StockoutPrediction,
  TransferProposal,
  TransportRoute,
} from '../types';
import { FORECAST_HORIZON_DAYS, SIMULATED_REFERENCE_DATE } from '../utils/constants';
import { diffDays, isValidIsoDate } from '../utils/date';
import { formatDaysRemaining, roundTo } from '../utils/sanitize';

/** Input parameters for {@link useInventoryIntelligence}. */
export interface InventoryIntelligenceInput {
  facilities: readonly Facility[];
  medicines: readonly Medicine[];
  batches: readonly Batch[];
  consumption: readonly ConsumptionRecord[];
  transportMatrix: readonly TransportRoute[];
  decisions: ReadonlyMap<string, DecisionRecord>;
  referenceDate?: string;
  horizonDays?: number;
}

/** Full memoized output produced by the pure deterministic `/domain` engine. */
export interface InventoryIntelligenceOutput {
  forecasts: Map<string, ForecastResult>;
  stockouts: StockoutPrediction[];
  stockoutByKey: Map<string, StockoutPrediction>;
  expiryRisks: ExpiryRiskAssessment[];
  transferProposals: TransferProposal[];
  procurementRecommendations: ProcurementRecommendation[];
  riskAlerts: RiskAlert[];
  compactContexts: CompactMedicineContext[];
  compactContextByMedicine: Map<string, CompactMedicineContext>;
  historyByKey: Map<string, ConsumptionRecord[]>;
  kpis: {
    criticalStockouts: number;
    highStockouts: number;
    totalUnitsAtExpiryRisk: number;
    totalValueAtExpiryRiskUsd: number;
    pendingTransfers: number;
    approvedTransfers: number;
    pendingProcurements: number;
    pendingProcurementValueUsd: number;
    expiryUnitsRescuable: number;
  };
}

const RISK_ORDER: Record<RiskAlert['riskLevel'], number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

/**
 * Pure memoized hook wiring all `/domain` deterministic intelligence functions
 * (forecasting, stockout prediction, FEFO expiry risk, redistribution matching,
 * and procurement planning). Recomputes strictly when its inputs change.
 */
export function useInventoryIntelligence(
  input: InventoryIntelligenceInput,
): InventoryIntelligenceOutput {
  const {
    facilities,
    medicines,
    batches,
    consumption,
    transportMatrix,
    decisions,
    referenceDate = SIMULATED_REFERENCE_DATE,
    horizonDays = FORECAST_HORIZON_DAYS,
  } = input;

  // Stage 1: Group historical consumption & compute forecasts only when history/horizon change
  const { historyByKey, forecasts } = useMemo(() => {
    const grouped = new Map<string, ConsumptionRecord[]>();
    for (const record of consumption) {
      const key = facilityMedicineKey(record.facilityId, record.medicineId);
      const list = grouped.get(key);
      if (list) {
        list.push(record);
      } else {
        grouped.set(key, [record]);
      }
    }

    const computedForecasts = new Map<string, ForecastResult>();
    for (const fac of facilities) {
      for (const med of medicines) {
        const key = facilityMedicineKey(fac.id, med.id);
        const series = grouped.get(key) ?? [];
        computedForecasts.set(key, forecastDemand(series, horizonDays, referenceDate));
      }
    }
    return { historyByKey: grouped, forecasts: computedForecasts };
  }, [facilities, medicines, consumption, horizonDays, referenceDate]);

  // Stage 2: Compute stockouts, expiry risks, and raw redistribution proposals from batches + forecasts
  const { stockouts, stockoutByKey, expiryRisks, baseProposals } = useMemo(() => {
    const batchesByKey = new Map<string, Batch[]>();
    for (const batch of batches) {
      const key = facilityMedicineKey(batch.facilityId, batch.medicineId);
      const list = batchesByKey.get(key);
      if (list) {
        list.push(batch);
      } else {
        batchesByKey.set(key, [batch]);
      }
    }

    const allStockouts: StockoutPrediction[] = [];
    const byKey = new Map<string, StockoutPrediction>();
    const allExpiry: ExpiryRiskAssessment[] = [];

    for (const fac of facilities) {
      for (const med of medicines) {
        const key = facilityMedicineKey(fac.id, med.id);
        const pairBatches = batchesByKey.get(key) ?? [];
        const forecast = forecasts.get(key) ?? forecastDemand([], horizonDays, referenceDate);

        // Usable stock excludes already-expired batches (`daysUntilExpiry <= 0`)
        const usableStock = pairBatches.reduce((sum, b) => {
          if (!isValidIsoDate(b.expiryDate)) {
            return sum;
          }
          return diffDays(referenceDate, b.expiryDate) > 0 ? sum + Math.max(0, b.quantity) : sum;
        }, 0);

        const prediction = predictStockout(usableStock, forecast, {
          facilityId: fac.id,
          medicineId: med.id,
          referenceDate,
        });
        allStockouts.push(prediction);
        byKey.set(key, prediction);

        const pairExpiry = assessExpiryRisk(pairBatches, forecast, referenceDate);
        allExpiry.push(...pairExpiry);
      }
    }

    const sortedExpiry = allExpiry.sort((a, b) => {
      const riskDiff = RISK_ORDER[a.riskLevel] - RISK_ORDER[b.riskLevel];
      if (riskDiff !== 0) {
        return riskDiff;
      }
      if (a.daysUntilExpiry !== b.daysUntilExpiry) {
        return a.daysUntilExpiry - b.daysUntilExpiry;
      }
      return a.batchId.localeCompare(b.batchId);
    });

    const proposals = matchRedistribution({
      facilities,
      medicines,
      batches,
      stockouts: allStockouts,
      expiryRisks: sortedExpiry,
      forecasts,
      transportMatrix,
      referenceDate,
    });

    return {
      stockouts: allStockouts,
      stockoutByKey: byKey,
      expiryRisks: sortedExpiry,
      baseProposals: proposals,
    };
  }, [facilities, medicines, batches, forecasts, transportMatrix, horizonDays, referenceDate]);

  // Stage 3: Overlay persisted human decisions, compute procurement accounting for approved/pending transfers, and assemble alerts & compact AI context
  return useMemo(() => {
    const transferProposals: TransferProposal[] = baseProposals.map((proposal) => {
      const decision = decisions.get(proposal.id);
      if (!decision || decision.entityType !== 'transfer') {
        return proposal;
      }
      return {
        ...proposal,
        status: decision.status,
        reviewedBy: decision.reviewedByName,
        reviewedByRole: decision.reviewedByRole,
        reviewedAt: decision.updatedAtIso,
        reviewNote: decision.note,
      };
    });

    // Sum approved (and non-rejected) incoming transfer units per recipient pair
    const incomingApprovedMap = new Map<string, number>();
    const candidateTransferCountMap = new Map<string, number>();
    for (const trf of transferProposals) {
      const recipientKey = facilityMedicineKey(trf.toFacilityId, trf.medicineId);
      if (trf.status === 'pending') {
        candidateTransferCountMap.set(
          recipientKey,
          (candidateTransferCountMap.get(recipientKey) ?? 0) + 1,
        );
      }
      if (trf.status === 'approved') {
        incomingApprovedMap.set(
          recipientKey,
          (incomingApprovedMap.get(recipientKey) ?? 0) + trf.quantity,
        );
      }
    }

    const procurementRecommendations: ProcurementRecommendation[] = [];
    for (const fac of facilities) {
      for (const med of medicines) {
        const key = facilityMedicineKey(fac.id, med.id);
        const stockout = stockoutByKey.get(key);
        const forecast = forecasts.get(key);
        if (!stockout || !forecast) {
          continue;
        }
        const incoming = incomingApprovedMap.get(key) ?? 0;
        const basePo = planProcurement(
          stockout.currentStock,
          forecast,
          med.leadTimeDays,
          med.safetyStockDays,
          {
            facilityId: fac.id,
            facilityName: fac.name,
            medicineId: med.id,
            medicineName: med.name,
            medicineAlias: med.aliasCode,
            unit: med.unit,
            incomingTransferUnits: incoming,
            unitCostUsd: med.unitCostUsd,
            referenceDate,
          },
        );
        const decision = decisions.get(basePo.id);
        procurementRecommendations.push(
          decision && decision.entityType === 'procurement'
            ? {
                ...basePo,
                status: decision.status,
                reviewedBy: decision.reviewedByName,
                reviewedByRole: decision.reviewedByRole,
                reviewedAt: decision.updatedAtIso,
                reviewNote: decision.note,
              }
            : basePo,
        );
      }
    }

    procurementRecommendations.sort((a, b) => {
      if ((b.reorderQuantity > 0 ? 1 : 0) !== (a.reorderQuantity > 0 ? 1 : 0)) {
        return b.reorderQuantity > 0 ? 1 : -1;
      }
      const uDiff = RISK_ORDER[a.urgency] - RISK_ORDER[b.urgency];
      if (uDiff !== 0) {
        return uDiff;
      }
      return b.estimatedCostUsd - a.estimatedCostUsd;
    });

    // Aggregate expiry risk per facility-medicine pair
    const expiryUnitsByKey = new Map<string, number>();
    const nearestExpiryByKey = new Map<string, string>();
    for (const er of expiryRisks) {
      const key = facilityMedicineKey(er.facilityId, er.medicineId);
      expiryUnitsByKey.set(key, roundTo((expiryUnitsByKey.get(key) ?? 0) + er.unitsAtRisk, 1));
      const existingNearest = nearestExpiryByKey.get(key);
      if (!existingNearest || er.expiryDate < existingNearest) {
        nearestExpiryByKey.set(key, er.expiryDate);
      }
    }

    const riskAlerts: RiskAlert[] = [];
    for (const fac of facilities) {
      for (const med of medicines) {
        const key = facilityMedicineKey(fac.id, med.id);
        const stockout = stockoutByKey.get(key);
        const forecast = forecasts.get(key);
        if (!stockout || !forecast) {
          continue;
        }
        const unitsAtExpiryRisk = expiryUnitsByKey.get(key) ?? 0;
        const candidateCount = candidateTransferCountMap.get(key) ?? 0;
        const daysLabel = formatDaysRemaining(stockout.daysUntilStockout);
        const summaryLine =
          stockout.riskLevel === 'critical' || stockout.riskLevel === 'high'
            ? `${stockout.currentStock} ${med.unit} left (${daysLabel}) · ${candidateCount > 0 ? `${candidateCount} transfer match` : 'procurement advised'}`
            : unitsAtExpiryRisk > 0
              ? `${unitsAtExpiryRisk} ${med.unit} projected at expiry risk under FEFO`
              : `${stockout.currentStock} ${med.unit} on hand (${daysLabel} cover)`;

        riskAlerts.push({
          id: `alt_${med.id}_${fac.id}`,
          type:
            stockout.riskLevel === 'low' && unitsAtExpiryRisk > 0 ? 'expiry' : 'stockout',
          facilityId: fac.id,
          facilityName: fac.name,
          facilityCode: fac.code,
          medicineId: med.id,
          medicineName: med.name,
          medicineAlias: med.aliasCode,
          category: med.category,
          unit: med.unit,
          riskLevel: stockout.riskLevel,
          currentStock: stockout.currentStock,
          averageDailyDemand: stockout.averageDailyDemand,
          daysUntilStockout: stockout.daysUntilStockout,
          projectedStockoutDate: stockout.projectedStockoutDate,
          trend: forecast.trend,
          unitsAtExpiryRisk,
          nearestExpiryDate: nearestExpiryByKey.get(key) ?? null,
          candidateTransferCount: candidateCount,
          summaryLine,
        });
      }
    }

    riskAlerts.sort((a, b) => {
      const rDiff = RISK_ORDER[a.riskLevel] - RISK_ORDER[b.riskLevel];
      if (rDiff !== 0) {
        return rDiff;
      }
      if (a.daysUntilStockout !== b.daysUntilStockout) {
        return a.daysUntilStockout - b.daysUntilStockout;
      }
      return b.unitsAtExpiryRisk - a.unitsAtExpiryRisk;
    });

    // Build compact medicine summaries for Gemini (keeps prompts small & strictly structured)
    const compactContexts: CompactMedicineContext[] = medicines.map((med) => ({
      medicineAlias: med.aliasCode,
      medicineName: med.name,
      unit: med.unit,
      facilities: facilities.map((fac) => {
        const key = facilityMedicineKey(fac.id, med.id);
        const st = stockoutByKey.get(key);
        const fc = forecasts.get(key);
        return {
          code: fac.code,
          name: fac.name,
          currentStock: st?.currentStock ?? 0,
          avgDailyDemand: st?.averageDailyDemand ?? 0,
          trend: fc?.trend ?? 'stable',
          daysUntilStockout:
            st && Number.isFinite(st.daysUntilStockout) ? st.daysUntilStockout : null,
          riskLevel: st?.riskLevel ?? 'low',
          unitsAtExpiryRisk: expiryUnitsByKey.get(key) ?? 0,
          nearestExpiryDate: nearestExpiryByKey.get(key) ?? null,
        };
      }),
      candidateTransfers: transferProposals
        .filter((t) => t.medicineId === med.id)
        .map((t) => ({
          id: t.id,
          from: t.fromFacilityName,
          to: t.toFacilityName,
          quantity: t.quantity,
          transitHours: t.transitHours,
          expiryUnitsSaved: t.expiryUnitsSaved,
          donorStockAfter: t.donorStockAfter,
          donorSafetyBuffer: t.donorSafetyBufferUnits,
          recipientDaysBefore: t.recipientDaysBefore,
          recipientDaysAfter: t.recipientDaysAfter,
          status: t.status,
        })),
      procurements: procurementRecommendations
        .filter((p) => p.medicineId === med.id && p.reorderQuantity > 0)
        .map((p) => ({
          facility: p.facilityName,
          reorderQuantity: p.reorderQuantity,
          reorderByDate: p.reorderByDate,
          leadTimeDays: p.leadTimeDays,
          incomingTransferUnits: p.incomingTransferUnits,
          urgency: p.urgency,
        })),
    }));

    const compactContextByMedicine = new Map<string, CompactMedicineContext>();
    medicines.forEach((med, idx) => {
      compactContextByMedicine.set(med.id, compactContexts[idx]);
    });

    const pendingTransfersList = transferProposals.filter((t) => t.status === 'pending');
    const pendingPoList = procurementRecommendations.filter(
      (p) => p.reorderQuantity > 0 && p.status === 'pending',
    );

    const kpis = {
      criticalStockouts: riskAlerts.filter((a) => a.riskLevel === 'critical').length,
      highStockouts: riskAlerts.filter((a) => a.riskLevel === 'high').length,
      totalUnitsAtExpiryRisk: roundTo(
        expiryRisks.reduce((sum, e) => sum + e.unitsAtRisk, 0),
        0,
      ),
      totalValueAtExpiryRiskUsd: roundTo(
        expiryRisks.reduce((sum, e) => sum + e.valueAtRiskUsd, 0),
        0,
      ),
      pendingTransfers: pendingTransfersList.length,
      approvedTransfers: transferProposals.filter((t) => t.status === 'approved').length,
      pendingProcurements: pendingPoList.length,
      pendingProcurementValueUsd: roundTo(
        pendingPoList.reduce((sum, p) => sum + p.estimatedCostUsd, 0),
        0,
      ),
      expiryUnitsRescuable: pendingTransfersList.reduce((sum, t) => sum + t.expiryUnitsSaved, 0),
    };

    return {
      forecasts,
      stockouts,
      stockoutByKey,
      expiryRisks,
      transferProposals,
      procurementRecommendations,
      riskAlerts,
      compactContexts,
      compactContextByMedicine,
      historyByKey,
      kpis,
    };
  }, [
    baseProposals,
    decisions,
    facilities,
    medicines,
    stockoutByKey,
    forecasts,
    expiryRisks,
    historyByKey,
    referenceDate,
  ]);
}
