import type {
  Batch,
  ConsumptionRecord,
  Facility,
  Medicine,
  TransportRoute,
} from '../types';
import {
  SEED_HISTORY_DAYS,
  SIMULATED_REFERENCE_DATE,
} from '../utils/constants';
import { addDays, getDayOfWeek } from '../utils/date';
import { roundTo } from '../utils/sanitize';

/** Complete deterministic simulated dataset returned by {@link createSeedDataset}. */
export interface SeedDataset {
  referenceDate: string;
  facilities: Facility[];
  medicines: Medicine[];
  batches: Batch[];
  consumption: ConsumptionRecord[];
  transportMatrix: TransportRoute[];
}

/**
 * Deterministic Mulberry32 PRNG so seed data is reproducible across reloads and tests.
 *
 * @param seed Integer seed.
 * @returns Pseudo-random generator returning values in `[0, 1)`.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Realistic clinic weekly seasonality multipliers (0=Sun .. 6=Sat). */
const CLINIC_WEEKLY_PATTERN = [0.78, 1.12, 1.1, 1.08, 1.06, 1.02, 0.84];

/** Three simulated healthcare facilities (A, B, C). */
export const SEED_FACILITIES: Facility[] = [
  {
    id: 'fac-a',
    code: 'A',
    name: 'Northgate General Hospital',
    shortName: 'Facility A · Northgate',
    region: 'North Metro',
    type: 'general_hospital',
    bedCount: 320,
    coldChainCapable: true,
  },
  {
    id: 'fac-b',
    code: 'B',
    name: 'Mercy Regional Medical Center',
    shortName: 'Facility B · Mercy',
    region: 'Central Valley',
    type: 'regional_medical',
    bedCount: 240,
    coldChainCapable: true,
  },
  {
    id: 'fac-c',
    code: 'C',
    name: 'Harborview Community Clinic',
    shortName: 'Facility C · Harborview',
    region: 'East Harbor',
    type: 'community_clinic',
    bedCount: 95,
    coldChainCapable: true,
  },
];

/** Nine essential medicines including mandated Medicine X, Y, and Z scenarios. */
export const SEED_MEDICINES: Medicine[] = [
  {
    id: 'med-x',
    aliasCode: 'MED-X',
    name: 'Medicine X (Amoxicillin-Clavulanate 625mg)',
    genericName: 'Amoxicillin / Clavulanic Acid',
    category: 'Antibiotic',
    unit: 'packs',
    unitCostUsd: 14.5,
    leadTimeDays: 7,
    safetyStockDays: 14,
    coldChainRequired: false,
    minTransferQty: 5,
    maxTransferQty: 60,
  },
  {
    id: 'med-y',
    aliasCode: 'MED-Y',
    name: 'Medicine Y (Insulin Glargine 100U/mL)',
    genericName: 'Insulin Glargine',
    category: 'Endocrine',
    unit: 'pens',
    unitCostUsd: 38.0,
    leadTimeDays: 9,
    safetyStockDays: 14,
    coldChainRequired: true,
    minTransferQty: 5,
    maxTransferQty: 50,
  },
  {
    id: 'med-z',
    aliasCode: 'MED-Z',
    name: 'Medicine Z (Ceftriaxone 1g IV Vial)',
    genericName: 'Ceftriaxone Sodium',
    category: 'Antibiotic',
    unit: 'vials',
    unitCostUsd: 11.2,
    leadTimeDays: 6,
    safetyStockDays: 14,
    coldChainRequired: false,
    minTransferQty: 5,
    maxTransferQty: 75,
  },
  {
    id: 'med-sal',
    aliasCode: 'MED-04',
    name: 'Salbutamol Inhaler 100mcg',
    genericName: 'Albuterol Sulfate',
    category: 'Respiratory',
    unit: 'inhalers',
    unitCostUsd: 9.8,
    leadTimeDays: 8,
    safetyStockDays: 14,
    coldChainRequired: false,
    minTransferQty: 5,
    maxTransferQty: 60,
  },
  {
    id: 'med-epi',
    aliasCode: 'MED-05',
    name: 'Epinephrine 1mg/mL Auto-Injector',
    genericName: 'Epinephrine',
    category: 'Emergency',
    unit: 'units',
    unitCostUsd: 86.0,
    leadTimeDays: 12,
    safetyStockDays: 14,
    coldChainRequired: false,
    minTransferQty: 2,
    maxTransferQty: 25,
  },
  {
    id: 'med-met',
    aliasCode: 'MED-06',
    name: 'Metformin 500mg Tablet Pack',
    genericName: 'Metformin Hydrochloride',
    category: 'Endocrine',
    unit: 'packs',
    unitCostUsd: 4.2,
    leadTimeDays: 5,
    safetyStockDays: 12,
    coldChainRequired: false,
    minTransferQty: 10,
    maxTransferQty: 120,
  },
  {
    id: 'med-ato',
    aliasCode: 'MED-07',
    name: 'Atorvastatin 20mg Tablet Pack',
    genericName: 'Atorvastatin Calcium',
    category: 'Cardiovascular',
    unit: 'packs',
    unitCostUsd: 6.5,
    leadTimeDays: 6,
    safetyStockDays: 12,
    coldChainRequired: false,
    minTransferQty: 10,
    maxTransferQty: 100,
  },
  {
    id: 'med-ome',
    aliasCode: 'MED-08',
    name: 'Omeprazole 20mg DR Pack',
    genericName: 'Omeprazole',
    category: 'Gastrointestinal',
    unit: 'packs',
    unitCostUsd: 5.4,
    leadTimeDays: 7,
    safetyStockDays: 12,
    coldChainRequired: false,
    minTransferQty: 8,
    maxTransferQty: 90,
  },
  {
    id: 'med-par',
    aliasCode: 'MED-09',
    name: 'Paracetamol 1g IV Infusion',
    genericName: 'Acetaminophen',
    category: 'Analgesic',
    unit: 'bottles',
    unitCostUsd: 3.9,
    leadTimeDays: 10,
    safetyStockDays: 14,
    coldChainRequired: false,
    minTransferQty: 10,
    maxTransferQty: 120,
  },
];

/** Directed transport matrix connecting Facilities A, B, and C. */
export const SEED_TRANSPORT_MATRIX: TransportRoute[] = [
  {
    fromFacilityId: 'fac-a',
    toFacilityId: 'fac-b',
    distanceKm: 42,
    transitHours: 2.5,
    estimatedCostUsd: 65,
    coldChainSupported: true,
  },
  {
    fromFacilityId: 'fac-b',
    toFacilityId: 'fac-a',
    distanceKm: 42,
    transitHours: 2.5,
    estimatedCostUsd: 65,
    coldChainSupported: true,
  },
  {
    fromFacilityId: 'fac-a',
    toFacilityId: 'fac-c',
    distanceKm: 68,
    transitHours: 4.0,
    estimatedCostUsd: 95,
    coldChainSupported: true,
  },
  {
    fromFacilityId: 'fac-c',
    toFacilityId: 'fac-a',
    distanceKm: 68,
    transitHours: 4.0,
    estimatedCostUsd: 95,
    coldChainSupported: true,
  },
  {
    fromFacilityId: 'fac-b',
    toFacilityId: 'fac-c',
    distanceKm: 31,
    transitHours: 1.8,
    estimatedCostUsd: 52,
    coldChainSupported: true,
  },
  {
    fromFacilityId: 'fac-c',
    toFacilityId: 'fac-b',
    distanceKm: 31,
    transitHours: 1.8,
    estimatedCostUsd: 52,
    coldChainSupported: true,
  },
];

interface DemandProfile {
  facilityId: string;
  medicineId: string;
  baseDaily: number;
  dailyDrift: number;
  noiseScale: number;
}

const DEMAND_PROFILES: DemandProfile[] = [
  // Medicine X: A has 5 units -> ~1.22/day => ~4.0 days until stockout!
  { facilityId: 'fac-a', medicineId: 'med-x', baseDaily: 1.18, dailyDrift: 0.0005, noiseScale: 0.04 },
  { facilityId: 'fac-b', medicineId: 'med-x', baseDaily: 1.4, dailyDrift: 0.0, noiseScale: 0.06 },
  { facilityId: 'fac-c', medicineId: 'med-x', baseDaily: 1.2, dailyDrift: 0.0004, noiseScale: 0.06 },

  // Medicine Y: A=80, B=10 (~4.8d Critical), C=15 (~11.5d Medium)
  { facilityId: 'fac-a', medicineId: 'med-y', baseDaily: 1.1, dailyDrift: 0.0, noiseScale: 0.05 },
  { facilityId: 'fac-b', medicineId: 'med-y', baseDaily: 1.85, dailyDrift: 0.003, noiseScale: 0.06 },
  { facilityId: 'fac-c', medicineId: 'med-y', baseDaily: 1.25, dailyDrift: 0.0005, noiseScale: 0.06 },

  // Medicine Z: A=20 (~8.2d High), B=15 (~6.0d High), C=120 (Surplus + expiry risk)
  { facilityId: 'fac-a', medicineId: 'med-z', baseDaily: 2.3, dailyDrift: 0.001, noiseScale: 0.08 },
  { facilityId: 'fac-b', medicineId: 'med-z', baseDaily: 2.4, dailyDrift: 0.001, noiseScale: 0.08 },
  { facilityId: 'fac-c', medicineId: 'med-z', baseDaily: 1.3, dailyDrift: -0.0005, noiseScale: 0.06 },

  // Salbutamol: winter rising demand; C runs short
  { facilityId: 'fac-a', medicineId: 'med-sal', baseDaily: 1.9, dailyDrift: 0.012, noiseScale: 0.08 },
  { facilityId: 'fac-b', medicineId: 'med-sal', baseDaily: 1.4, dailyDrift: 0.006, noiseScale: 0.06 },
  { facilityId: 'fac-c', medicineId: 'med-sal', baseDaily: 2.1, dailyDrift: 0.016, noiseScale: 0.08 },

  // Epinephrine: low steady emergency usage + expired/near-expiry batches
  { facilityId: 'fac-a', medicineId: 'med-epi', baseDaily: 0.55, dailyDrift: 0.0, noiseScale: 0.05 },
  { facilityId: 'fac-b', medicineId: 'med-epi', baseDaily: 0.45, dailyDrift: 0.0, noiseScale: 0.05 },
  { facilityId: 'fac-c', medicineId: 'med-epi', baseDaily: 0.4, dailyDrift: 0.0, noiseScale: 0.05 },

  // Metformin: high-volume chronic stable
  { facilityId: 'fac-a', medicineId: 'med-met', baseDaily: 6.2, dailyDrift: 0.002, noiseScale: 0.06 },
  { facilityId: 'fac-b', medicineId: 'med-met', baseDaily: 5.1, dailyDrift: 0.0, noiseScale: 0.06 },
  { facilityId: 'fac-c', medicineId: 'med-met', baseDaily: 3.4, dailyDrift: 0.001, noiseScale: 0.06 },

  // Atorvastatin: falling trend, healthy buffers
  { facilityId: 'fac-a', medicineId: 'med-ato', baseDaily: 3.6, dailyDrift: -0.015, noiseScale: 0.06 },
  { facilityId: 'fac-b', medicineId: 'med-ato', baseDaily: 2.8, dailyDrift: -0.012, noiseScale: 0.05 },
  { facilityId: 'fac-c', medicineId: 'med-ato', baseDaily: 1.9, dailyDrift: -0.008, noiseScale: 0.05 },

  // Omeprazole: A facing high risk, B has surplus
  { facilityId: 'fac-a', medicineId: 'med-ome', baseDaily: 2.1, dailyDrift: 0.01, noiseScale: 0.07 },
  { facilityId: 'fac-b', medicineId: 'med-ome', baseDaily: 1.3, dailyDrift: 0.0, noiseScale: 0.05 },
  { facilityId: 'fac-c', medicineId: 'med-ome', baseDaily: 1.6, dailyDrift: 0.002, noiseScale: 0.06 },

  // Paracetamol IV: all three facilities lean -> drives Procurement recommendations
  { facilityId: 'fac-a', medicineId: 'med-par', baseDaily: 4.5, dailyDrift: 0.008, noiseScale: 0.07 },
  { facilityId: 'fac-b', medicineId: 'med-par', baseDaily: 3.8, dailyDrift: 0.006, noiseScale: 0.07 },
  { facilityId: 'fac-c', medicineId: 'med-par', baseDaily: 2.6, dailyDrift: 0.005, noiseScale: 0.06 },
];

/**
 * Generate the complete simulated MediFlow dataset anchored to `referenceDate`.
 * Includes 3 facilities, 9 medicines, FEFO batches (with exact Medicine X/Y/Z quantities),
 * 90 days of daily consumption history, and the directed transport matrix.
 *
 * Exact mandated inventory totals (usable units):
 * - Medicine X: Facility A = 5 (~4 days left), Facility B = 100 (55 expiring in 24d), Facility C = 20
 * - Medicine Y: Facility A = 80, Facility B = 10, Facility C = 15
 * - Medicine Z: Facility A = 20, Facility B = 15, Facility C = 120
 *
 * @param referenceDate Anchor ISO date (defaults to {@link SIMULATED_REFERENCE_DATE}).
 * @returns Deterministic {@link SeedDataset}.
 */
export function createSeedDataset(
  referenceDate: string = SIMULATED_REFERENCE_DATE,
): SeedDataset {
  const rand = mulberry32(20261208);

  const batches: Batch[] = [
    // --- Medicine X (A=5, B=100, C=20) ---
    {
      id: 'bat-mx-a1',
      batchNumber: 'AMX-26A1',
      facilityId: 'fac-a',
      medicineId: 'med-x',
      quantity: 5,
      expiryDate: addDays(referenceDate, 118),
      receivedDate: addDays(referenceDate, -45),
      unitCostUsd: 14.5,
    },
    {
      id: 'bat-mx-b1',
      batchNumber: 'AMX-26B1',
      facilityId: 'fac-b',
      medicineId: 'med-x',
      quantity: 55,
      expiryDate: addDays(referenceDate, 24), // Expiring before Facility B can consume all 55!
      receivedDate: addDays(referenceDate, -140),
      unitCostUsd: 14.5,
    },
    {
      id: 'bat-mx-b2',
      batchNumber: 'AMX-26B2',
      facilityId: 'fac-b',
      medicineId: 'med-x',
      quantity: 45,
      expiryDate: addDays(referenceDate, 165),
      receivedDate: addDays(referenceDate, -18),
      unitCostUsd: 14.5,
    },
    {
      id: 'bat-mx-c1',
      batchNumber: 'AMX-26C1',
      facilityId: 'fac-c',
      medicineId: 'med-x',
      quantity: 20,
      expiryDate: addDays(referenceDate, 92),
      receivedDate: addDays(referenceDate, -30),
      unitCostUsd: 14.5,
    },

    // --- Medicine Y (A=80, B=10, C=15) ---
    {
      id: 'bat-my-a1',
      batchNumber: 'INS-26A1',
      facilityId: 'fac-a',
      medicineId: 'med-y',
      quantity: 42,
      expiryDate: addDays(referenceDate, 28),
      receivedDate: addDays(referenceDate, -95),
      unitCostUsd: 38.0,
    },
    {
      id: 'bat-my-a2',
      batchNumber: 'INS-26A2',
      facilityId: 'fac-a',
      medicineId: 'med-y',
      quantity: 38,
      expiryDate: addDays(referenceDate, 148),
      receivedDate: addDays(referenceDate, -12),
      unitCostUsd: 38.0,
    },
    {
      id: 'bat-my-b1',
      batchNumber: 'INS-26B1',
      facilityId: 'fac-b',
      medicineId: 'med-y',
      quantity: 10,
      expiryDate: addDays(referenceDate, 84),
      receivedDate: addDays(referenceDate, -40),
      unitCostUsd: 38.0,
    },
    {
      id: 'bat-my-c1',
      batchNumber: 'INS-26C1',
      facilityId: 'fac-c',
      medicineId: 'med-y',
      quantity: 15,
      expiryDate: addDays(referenceDate, 76),
      receivedDate: addDays(referenceDate, -36),
      unitCostUsd: 38.0,
    },

    // --- Medicine Z (A=20, B=15, C=120) ---
    {
      id: 'bat-mz-a1',
      batchNumber: 'CEF-26A1',
      facilityId: 'fac-a',
      medicineId: 'med-z',
      quantity: 20,
      expiryDate: addDays(referenceDate, 105),
      receivedDate: addDays(referenceDate, -32),
      unitCostUsd: 11.2,
    },
    {
      id: 'bat-mz-b1',
      batchNumber: 'CEF-26B1',
      facilityId: 'fac-b',
      medicineId: 'med-z',
      quantity: 15,
      expiryDate: addDays(referenceDate, 98),
      receivedDate: addDays(referenceDate, -38),
      unitCostUsd: 11.2,
    },
    {
      id: 'bat-mz-c1',
      batchNumber: 'CEF-26C1',
      facilityId: 'fac-c',
      medicineId: 'med-z',
      quantity: 62,
      expiryDate: addDays(referenceDate, 26),
      receivedDate: addDays(referenceDate, -135),
      unitCostUsd: 11.2,
    },
    {
      id: 'bat-mz-c2',
      batchNumber: 'CEF-26C2',
      facilityId: 'fac-c',
      medicineId: 'med-z',
      quantity: 58,
      expiryDate: addDays(referenceDate, 175),
      receivedDate: addDays(referenceDate, -15),
      unitCostUsd: 11.2,
    },

    // --- Salbutamol Inhaler ---
    {
      id: 'bat-sal-a1',
      batchNumber: 'SAL-26A1',
      facilityId: 'fac-a',
      medicineId: 'med-sal',
      quantity: 110,
      expiryDate: addDays(referenceDate, 140),
      receivedDate: addDays(referenceDate, -20),
      unitCostUsd: 9.8,
    },
    {
      id: 'bat-sal-b1',
      batchNumber: 'SAL-26B1',
      facilityId: 'fac-b',
      medicineId: 'med-sal',
      quantity: 95,
      expiryDate: addDays(referenceDate, 36),
      receivedDate: addDays(referenceDate, -120),
      unitCostUsd: 9.8,
    },
    {
      id: 'bat-sal-c1',
      batchNumber: 'SAL-26C1',
      facilityId: 'fac-c',
      medicineId: 'med-sal',
      quantity: 14,
      expiryDate: addDays(referenceDate, 112),
      receivedDate: addDays(referenceDate, -28),
      unitCostUsd: 9.8,
    },

    // --- Epinephrine (includes 1 expired batch for discard & 1 short-dated for discount/return) ---
    {
      id: 'bat-epi-a1',
      batchNumber: 'EPI-26A1',
      facilityId: 'fac-a',
      medicineId: 'med-epi',
      quantity: 16,
      expiryDate: addDays(referenceDate, 15),
      receivedDate: addDays(referenceDate, -210),
      unitCostUsd: 86.0,
    },
    {
      id: 'bat-epi-a2',
      batchNumber: 'EPI-26A2',
      facilityId: 'fac-a',
      medicineId: 'med-epi',
      quantity: 18,
      expiryDate: addDays(referenceDate, 190),
      receivedDate: addDays(referenceDate, -22),
      unitCostUsd: 86.0,
    },
    {
      id: 'bat-epi-b0',
      batchNumber: 'EPI-25B0',
      facilityId: 'fac-b',
      medicineId: 'med-epi',
      quantity: 4,
      expiryDate: addDays(referenceDate, -3), // Expired 3 days ago -> discard
      receivedDate: addDays(referenceDate, -365),
      unitCostUsd: 86.0,
    },
    {
      id: 'bat-epi-b1',
      batchNumber: 'EPI-26B1',
      facilityId: 'fac-b',
      medicineId: 'med-epi',
      quantity: 22,
      expiryDate: addDays(referenceDate, 154),
      receivedDate: addDays(referenceDate, -40),
      unitCostUsd: 86.0,
    },
    {
      id: 'bat-epi-c1',
      batchNumber: 'EPI-26C1',
      facilityId: 'fac-c',
      medicineId: 'med-epi',
      quantity: 14,
      expiryDate: addDays(referenceDate, 132),
      receivedDate: addDays(referenceDate, -50),
      unitCostUsd: 86.0,
    },

    // --- Metformin (healthy chronic stock) ---
    {
      id: 'bat-met-a1',
      batchNumber: 'MET-26A1',
      facilityId: 'fac-a',
      medicineId: 'med-met',
      quantity: 260,
      expiryDate: addDays(referenceDate, 210),
      receivedDate: addDays(referenceDate, -24),
      unitCostUsd: 4.2,
    },
    {
      id: 'bat-met-b1',
      batchNumber: 'MET-26B1',
      facilityId: 'fac-b',
      medicineId: 'med-met',
      quantity: 215,
      expiryDate: addDays(referenceDate, 185),
      receivedDate: addDays(referenceDate, -30),
      unitCostUsd: 4.2,
    },
    {
      id: 'bat-met-c1',
      batchNumber: 'MET-26C1',
      facilityId: 'fac-c',
      medicineId: 'med-met',
      quantity: 145,
      expiryDate: addDays(referenceDate, 195),
      receivedDate: addDays(referenceDate, -19),
      unitCostUsd: 4.2,
    },

    // --- Atorvastatin (falling trend, one warning batch at A) ---
    {
      id: 'bat-ato-a1',
      batchNumber: 'ATO-26A1',
      facilityId: 'fac-a',
      medicineId: 'med-ato',
      quantity: 92,
      expiryDate: addDays(referenceDate, 44),
      receivedDate: addDays(referenceDate, -150),
      unitCostUsd: 6.5,
    },
    {
      id: 'bat-ato-b1',
      batchNumber: 'ATO-26B1',
      facilityId: 'fac-b',
      medicineId: 'med-ato',
      quantity: 112,
      expiryDate: addDays(referenceDate, 160),
      receivedDate: addDays(referenceDate, -40),
      unitCostUsd: 6.5,
    },
    {
      id: 'bat-ato-c1',
      batchNumber: 'ATO-26C1',
      facilityId: 'fac-c',
      medicineId: 'med-ato',
      quantity: 86,
      expiryDate: addDays(referenceDate, 172),
      receivedDate: addDays(referenceDate, -35),
      unitCostUsd: 6.5,
    },

    // --- Omeprazole (A low/high risk, B surplus) ---
    {
      id: 'bat-ome-a1',
      batchNumber: 'OME-26A1',
      facilityId: 'fac-a',
      medicineId: 'med-ome',
      quantity: 22,
      expiryDate: addDays(referenceDate, 128),
      receivedDate: addDays(referenceDate, -31),
      unitCostUsd: 5.4,
    },
    {
      id: 'bat-ome-b1',
      batchNumber: 'OME-26B1',
      facilityId: 'fac-b',
      medicineId: 'med-ome',
      quantity: 108,
      expiryDate: addDays(referenceDate, 42),
      receivedDate: addDays(referenceDate, -110),
      unitCostUsd: 5.4,
    },
    {
      id: 'bat-ome-c1',
      batchNumber: 'OME-26C1',
      facilityId: 'fac-c',
      medicineId: 'med-ome',
      quantity: 64,
      expiryDate: addDays(referenceDate, 145),
      receivedDate: addDays(referenceDate, -26),
      unitCostUsd: 5.4,
    },

    // --- Paracetamol IV (all three lean -> pure procurement case) ---
    {
      id: 'bat-par-a1',
      batchNumber: 'PAR-26A1',
      facilityId: 'fac-a',
      medicineId: 'med-par',
      quantity: 44,
      expiryDate: addDays(referenceDate, 150),
      receivedDate: addDays(referenceDate, -25),
      unitCostUsd: 3.9,
    },
    {
      id: 'bat-par-b1',
      batchNumber: 'PAR-26B1',
      facilityId: 'fac-b',
      medicineId: 'med-par',
      quantity: 38,
      expiryDate: addDays(referenceDate, 138),
      receivedDate: addDays(referenceDate, -22),
      unitCostUsd: 3.9,
    },
    {
      id: 'bat-par-c1',
      batchNumber: 'PAR-26C1',
      facilityId: 'fac-c',
      medicineId: 'med-par',
      quantity: 26,
      expiryDate: addDays(referenceDate, 162),
      receivedDate: addDays(referenceDate, -18),
      unitCostUsd: 3.9,
    },
  ];

  // Generate 90 days of daily consumption history ending on referenceDate
  const consumption: ConsumptionRecord[] = [];
  for (const profile of DEMAND_PROFILES) {
    for (let offset = SEED_HISTORY_DAYS - 1; offset >= 0; offset -= 1) {
      const dayNumber = SEED_HISTORY_DAYS - 1 - offset; // 0 .. 89
      const date = addDays(referenceDate, -offset);
      const dow = getDayOfWeek(date);
      const seasonal = CLINIC_WEEKLY_PATTERN[dow];
      const noise = 1 + (rand() * 2 - 1) * profile.noiseScale;
      const level = Math.max(0.1, profile.baseDaily + profile.dailyDrift * dayNumber);
      const dispensed = roundTo(Math.max(0, level * seasonal * noise), 2);
      consumption.push({
        date,
        facilityId: profile.facilityId,
        medicineId: profile.medicineId,
        unitsDispensed: dispensed,
      });
    }
  }

  return {
    referenceDate,
    facilities: SEED_FACILITIES,
    medicines: SEED_MEDICINES,
    batches,
    consumption,
    transportMatrix: SEED_TRANSPORT_MATRIX,
  };
}
