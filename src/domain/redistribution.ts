import type {
  Batch,
  ExpiryRiskAssessment,
  Facility,
  ForecastResult,
  Medicine,
  StockoutPrediction,
  TransferBatchAllocation,
  TransferProposal,
  TransportRoute,
} from '../types';
import {
  DONOR_PROTECTION_HORIZON_DAYS,
  MEDIUM_DAYS_THRESHOLD,
  MIN_USABLE_DAYS_ON_ARRIVAL,
  RECIPIENT_TARGET_COVERAGE_DAYS,
  SAFETY_STOCK_DAYS,
  SIMULATED_REFERENCE_DATE,
} from '../utils/constants';
import { diffDays, isValidIsoDate } from '../utils/date';
import { roundTo } from '../utils/sanitize';

/** Input container for {@link matchRedistribution}. */
export interface RedistributionInput {
  facilities: readonly Facility[];
  medicines: readonly Medicine[];
  batches: readonly Batch[];
  stockouts: readonly StockoutPrediction[];
  expiryRisks: readonly ExpiryRiskAssessment[];
  forecasts: ReadonlyMap<string, ForecastResult>;
  transportMatrix: readonly TransportRoute[];
  referenceDate?: string;
}

/** Build a stable lookup key for facility-medicine pairs. */
export function facilityMedicineKey(facilityId: string, medicineId: string): string {
  return `${facilityId}::${medicineId}`;
}

/**
 * Find the directed transport route between two facilities, returning undefined if unreachable.
 *
 * @param matrix Available directed transport routes.
 * @param fromId Donor facility ID.
 * @param toId Recipient facility ID.
 * @returns Matching TransportRoute or undefined.
 */
function findRoute(
  matrix: readonly TransportRoute[],
  fromId: string,
  toId: string,
): TransportRoute | undefined {
  return matrix.find((r) => r.fromFacilityId === fromId && r.toFacilityId === toId);
}

/**
 * Sum forecasted demand across a fixed day horizon for a facility-medicine pair.
 *
 * @param forecast Demand forecast output.
 * @param days Number of days to sum.
 * @returns Total expected units consumed.
 */
function sumForecastDemand(forecast: ForecastResult | undefined, days: number): number {
  if (!forecast || days <= 0) {
    return 0;
  }
  let total = 0;
  for (let i = 0; i < days; i += 1) {
    total +=
      i < forecast.dailyForecast.length
        ? Math.max(0, forecast.dailyForecast[i].predicted)
        : Math.max(0, forecast.averageDailyDemand);
  }
  return total;
}

/**
 * Match donor facilities carrying true surplus inventory to recipient facilities facing
 * predicted shortages (`daysUntilStockout <= MEDIUM_DAYS_THRESHOLD`).
 *
 * Hard safety invariants:
 * 1. A donor is NEVER left below its own forecasted need (`DONOR_PROTECTION_HORIZON_DAYS`)
 *    plus its safety stock buffer (`medicine.safetyStockDays`).
 * 2. Batches that would be expired or have fewer than `MIN_USABLE_DAYS_ON_ARRIVAL` usable days
 *    remaining on arrival are strictly excluded.
 * 3. Cold-chain medicines require a cold-chain supported route AND cold-chain recipient facility.
 * 4. Earliest-expiring usable batches (FEFO) are preferred to minimize network wastage.
 * 5. Min/max transfer quantity constraints are enforced.
 * 6. Deterministic ranking and tie-breaking by priority score, recipient urgency, expiry units
 *    saved, shortest transit time, and stable lexical IDs.
 *
 * @param input Network facilities, medicines, batches, predictions, expiry risks, forecasts, routes.
 * @returns Deterministically ranked array of pending {@link TransferProposal} objects.
 */
export function matchRedistribution(input: RedistributionInput): TransferProposal[] {
  const {
    facilities,
    medicines,
    batches,
    stockouts,
    expiryRisks,
    forecasts,
    transportMatrix,
  } = input;

  if (facilities.length < 2 || medicines.length === 0) {
    return [];
  }

  const refDate =
    input.referenceDate && isValidIsoDate(input.referenceDate)
      ? input.referenceDate
      : SIMULATED_REFERENCE_DATE;

  const facilityMap = new Map(facilities.map((f) => [f.id, f]));
  const medicineMap = new Map(medicines.map((m) => [m.id, m]));
  const expiryMap = new Map(expiryRisks.map((e) => [e.batchId, e]));

  // Mutable working batch availability so multiple recipients cannot double-allocate donor stock
  const batchRemaining = new Map<string, number>();
  for (const batch of batches) {
    if (Number.isFinite(batch.quantity) && batch.quantity > 0 && isValidIsoDate(batch.expiryDate)) {
      const daysLeft = diffDays(refDate, batch.expiryDate);
      if (daysLeft > 0) {
        batchRemaining.set(batch.id, batch.quantity);
      }
    }
  }

  // Track donor usable total stock across allocations
  const usableStockByPair = new Map<string, number>();
  for (const batch of batches) {
    const qty = batchRemaining.get(batch.id) ?? 0;
    if (qty > 0) {
      const key = facilityMedicineKey(batch.facilityId, batch.medicineId);
      usableStockByPair.set(key, (usableStockByPair.get(key) ?? 0) + qty);
    }
  }

  // Identify shortage recipients ordered most-urgent first (deterministic tie-break)
  const shortageRecipients = stockouts
    .filter(
      (s) =>
        Number.isFinite(s.daysUntilStockout) &&
        s.daysUntilStockout <= MEDIUM_DAYS_THRESHOLD &&
        s.averageDailyDemand > 0,
    )
    .sort((a, b) => {
      if (a.daysUntilStockout !== b.daysUntilStockout) {
        return a.daysUntilStockout - b.daysUntilStockout;
      }
      const medCmp = a.medicineId.localeCompare(b.medicineId);
      if (medCmp !== 0) {
        return medCmp;
      }
      return a.facilityId.localeCompare(b.facilityId);
    });

  const proposals: TransferProposal[] = [];

  for (const recipient of shortageRecipients) {
    const medicine = medicineMap.get(recipient.medicineId);
    const toFacility = facilityMap.get(recipient.facilityId);
    if (!medicine || !toFacility) {
      continue;
    }
    if (medicine.coldChainRequired && !toFacility.coldChainCapable) {
      continue;
    }

    const recipientKey = facilityMedicineKey(recipient.facilityId, recipient.medicineId);
    const recipientForecast = forecasts.get(recipientKey);
    const targetUnits = Math.ceil(
      sumForecastDemand(recipientForecast, RECIPIENT_TARGET_COVERAGE_DAYS),
    );
    let recipientStock = recipient.currentStock;
    let remainingNeed = Math.max(0, targetUnits - Math.floor(recipientStock));

    if (remainingNeed < medicine.minTransferQty) {
      continue;
    }

    // Evaluate all candidate donor facilities for this medicine
    const candidates = facilities
      .filter((f) => f.id !== recipient.facilityId)
      .map((donorFacility) => {
        const route = findRoute(transportMatrix, donorFacility.id, toFacility.id);
        if (!route) {
          return null;
        }
        if (medicine.coldChainRequired && !route.coldChainSupported) {
          return null;
        }
        if (route.transitHours < 0 || !Number.isFinite(route.transitHours)) {
          return null;
        }

        const donorKey = facilityMedicineKey(donorFacility.id, medicine.id);
        const donorStock = usableStockByPair.get(donorKey) ?? 0;
        const donorForecast = forecasts.get(donorKey);
        const safetyDays = medicine.safetyStockDays ?? SAFETY_STOCK_DAYS;
        const donorOwnNeed = sumForecastDemand(donorForecast, DONOR_PROTECTION_HORIZON_DAYS);
        const donorSafetyBuffer = Math.ceil(
          donorOwnNeed + (donorForecast?.averageDailyDemand ?? 0) * safetyDays,
        );
        const trueSurplus = Math.floor(donorStock - donorSafetyBuffer);

        if (trueSurplus < medicine.minTransferQty) {
          return null;
        }

        const transitDays = Math.ceil(route.transitHours / 24);
        const usableBatches = batches
          .filter((b) => {
            if (b.facilityId !== donorFacility.id || b.medicineId !== medicine.id) {
              return false;
            }
            const avail = batchRemaining.get(b.id) ?? 0;
            if (avail <= 0) {
              return false;
            }
            const daysRemainingOnArrival = diffDays(refDate, b.expiryDate) - transitDays;
            return daysRemainingOnArrival >= MIN_USABLE_DAYS_ON_ARRIVAL;
          })
          .sort((a, b) => {
            const cmpDate = a.expiryDate.localeCompare(b.expiryDate);
            return cmpDate !== 0 ? cmpDate : a.id.localeCompare(b.id);
          });

        const totalUsableFromBatches = usableBatches.reduce(
          (sum, b) => sum + Math.floor(batchRemaining.get(b.id) ?? 0),
          0,
        );
        const availableToShip = Math.min(trueSurplus, totalUsableFromBatches);
        if (availableToShip < medicine.minTransferQty) {
          return null;
        }

        const expiryRiskUnitsAvailable = usableBatches.reduce((sum, b) => {
          const er = expiryMap.get(b.id);
          return sum + (er ? Math.min(er.unitsAtRisk, batchRemaining.get(b.id) ?? 0) : 0);
        }, 0);

        return {
          donorFacility,
          donorKey,
          donorStock,
          donorSafetyBuffer,
          availableToShip,
          route,
          transitDays,
          usableBatches,
          expiryRiskUnitsAvailable,
        };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null)
      .sort((a, b) => {
        // Prefer donors with more near-expiry units at risk (wastage prevention),
        // then faster transit, then larger surplus, then lexical facility ID.
        if (Math.round(b.expiryRiskUnitsAvailable) !== Math.round(a.expiryRiskUnitsAvailable)) {
          return b.expiryRiskUnitsAvailable - a.expiryRiskUnitsAvailable;
        }
        if (a.route.transitHours !== b.route.transitHours) {
          return a.route.transitHours - b.route.transitHours;
        }
        if (b.availableToShip !== a.availableToShip) {
          return b.availableToShip - a.availableToShip;
        }
        return a.donorFacility.id.localeCompare(b.donorFacility.id);
      });

    for (const candidate of candidates) {
      if (remainingNeed < medicine.minTransferQty) {
        break;
      }

      const maxQty = Math.max(medicine.minTransferQty, medicine.maxTransferQty);
      const transferQty = Math.min(remainingNeed, candidate.availableToShip, maxQty);
      if (transferQty < medicine.minTransferQty) {
        continue;
      }

      // Guard: re-verify donor safety buffer invariant strictly
      if (candidate.donorStock - transferQty < candidate.donorSafetyBuffer) {
        continue;
      }

      // Allocate FEFO batches
      let toAllocate = transferQty;
      const allocations: TransferBatchAllocation[] = [];
      let expiryUnitsSaved = 0;

      for (const batch of candidate.usableBatches) {
        if (toAllocate <= 0) {
          break;
        }
        const available = Math.floor(batchRemaining.get(batch.id) ?? 0);
        if (available <= 0) {
          continue;
        }
        const take = Math.min(available, toAllocate);
        const daysRemainingOnArrival = diffDays(refDate, batch.expiryDate) - candidate.transitDays;
        allocations.push({
          batchId: batch.id,
          batchNumber: batch.batchNumber,
          quantity: take,
          expiryDate: batch.expiryDate,
          daysRemainingOnArrival,
        });

        const er = expiryMap.get(batch.id);
        if (er && er.unitsAtRisk > 0) {
          expiryUnitsSaved += Math.min(take, Math.round(er.unitsAtRisk));
        }

        batchRemaining.set(batch.id, available - take);
        toAllocate -= take;
      }

      const allocatedTotal = transferQty - toAllocate;
      if (allocatedTotal < medicine.minTransferQty) {
        continue;
      }

      const donorStockAfter = roundTo(candidate.donorStock - allocatedTotal, 1);
      usableStockByPair.set(candidate.donorKey, donorStockAfter);

      const daysBefore =
        recipient.averageDailyDemand > 0
          ? roundTo(recipientStock / recipient.averageDailyDemand, 1)
          : recipient.daysUntilStockout;
      recipientStock += allocatedTotal;
      const daysAfter =
        recipient.averageDailyDemand > 0
          ? roundTo(recipientStock / recipient.averageDailyDemand, 1)
          : daysBefore;
      remainingNeed = Math.max(0, remainingNeed - allocatedTotal);

      // Composite deterministic priority score (higher = act sooner)
      const urgencyWeight = Math.max(0, 30 - daysBefore) * 3;
      const expiryWeight = Math.min(40, expiryUnitsSaved * 1.5);
      const transitPenalty = candidate.route.transitHours * 0.5;
      const priorityScore = roundTo(Math.max(1, urgencyWeight + expiryWeight - transitPenalty), 1);

      proposals.push({
        id: `trf_${medicine.id}_${candidate.donorFacility.id}_to_${toFacility.id}`,
        medicineId: medicine.id,
        medicineName: medicine.name,
        medicineAlias: medicine.aliasCode,
        unit: medicine.unit,
        fromFacilityId: candidate.donorFacility.id,
        fromFacilityName: candidate.donorFacility.name,
        toFacilityId: toFacility.id,
        toFacilityName: toFacility.name,
        quantity: allocatedTotal,
        batches: allocations,
        distanceKm: candidate.route.distanceKm,
        transitHours: candidate.route.transitHours,
        transitDays: candidate.transitDays,
        estimatedCostUsd: candidate.route.estimatedCostUsd,
        recipientDaysBefore: daysBefore,
        recipientDaysAfter: daysAfter,
        donorStockBefore: roundTo(candidate.donorStock, 1),
        donorStockAfter,
        donorSafetyBufferUnits: candidate.donorSafetyBuffer,
        expiryUnitsSaved,
        priorityScore,
        status: 'pending',
      });
    }
  }

  return proposals.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    if (a.recipientDaysBefore !== b.recipientDaysBefore) {
      return a.recipientDaysBefore - b.recipientDaysBefore;
    }
    return a.id.localeCompare(b.id);
  });
}
