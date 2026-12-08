import { z } from 'zod';

/** Supported RBAC roles enforced across the UI and Firestore security rules. */
export type UserRole = 'admin' | 'supply_manager' | 'pharmacist';

/** Four-tier non-color-only risk classification. */
export type RiskLevel = 'critical' | 'high' | 'medium' | 'low';

/** Demand trend classification derived from linear slope of smoothed series. */
export type TrendLabel = 'rising' | 'stable' | 'falling';

/** FEFO expiry recommended disposition action. */
export type ExpiryAction = 'use_first' | 'redistribute' | 'discount_return' | 'discard';

/** Human-in-the-loop approval lifecycle status for transfers and procurement orders. */
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

/** Origin of an AI explanation response. */
export type ExplanationSource = 'gemini' | 'cache' | 'fallback';

/** Authenticated or sandbox user profile. */
export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  facilityId: string | null;
  isLiveAuth: boolean;
}

/** Healthcare facility participating in the supply network. */
export interface Facility {
  id: string;
  code: 'A' | 'B' | 'C' | string;
  name: string;
  shortName: string;
  region: string;
  type: 'general_hospital' | 'regional_medical' | 'community_clinic';
  bedCount: number;
  coldChainCapable: boolean;
}

/** Medicine catalog record. */
export interface Medicine {
  id: string;
  aliasCode: string;
  name: string;
  genericName: string;
  category: string;
  unit: string;
  unitCostUsd: number;
  leadTimeDays: number;
  safetyStockDays: number;
  coldChainRequired: boolean;
  minTransferQty: number;
  maxTransferQty: number;
}

/** Lot/batch of a medicine held at a specific facility with an explicit expiry date. */
export interface Batch {
  id: string;
  batchNumber: string;
  facilityId: string;
  medicineId: string;
  quantity: number;
  expiryDate: string; // YYYY-MM-DD (UTC)
  receivedDate: string; // YYYY-MM-DD (UTC)
  unitCostUsd: number;
}

/** Single day's historical consumption record at a facility for a medicine. */
export interface ConsumptionRecord {
  date: string; // YYYY-MM-DD (UTC)
  facilityId: string;
  medicineId: string;
  unitsDispensed: number;
}

/** Directed transport link between two facilities. */
export interface TransportRoute {
  fromFacilityId: string;
  toFacilityId: string;
  distanceKm: number;
  transitHours: number;
  estimatedCostUsd: number;
  coldChainSupported: boolean;
}

/** Single forecast horizon point with lower/upper confidence bounds. */
export interface ForecastPoint {
  date: string; // YYYY-MM-DD
  dayIndex: number;
  predicted: number;
  lower: number;
  upper: number;
  seasonalFactor: number;
}

/** Output of deterministic demand forecasting (`forecastDemand`). */
export interface ForecastResult {
  dailyForecast: ForecastPoint[];
  averageDailyDemand: number;
  trend: TrendLabel;
  trendSlopePerDay: number;
  historyDaysUsed: number;
  residualStdDev: number;
  hasInsufficientData: boolean;
}

/** Output of deterministic stockout prediction (`predictStockout`). */
export interface StockoutPrediction {
  facilityId: string;
  medicineId: string;
  currentStock: number;
  daysUntilStockout: number; // Number.POSITIVE_INFINITY if zero forecast demand
  projectedStockoutDate: string | null;
  riskLevel: RiskLevel;
  averageDailyDemand: number;
  depletionCurve: { date: string; projectedStock: number }[];
  hadNegativeStockInput: boolean;
}

/** Single batch expiry risk assessment using FEFO consumption ordering. */
export interface ExpiryRiskAssessment {
  batchId: string;
  batchNumber: string;
  facilityId: string;
  medicineId: string;
  expiryDate: string;
  daysUntilExpiry: number;
  totalUnits: number;
  unitsConsumedBeforeExpiry: number;
  unitsAtRisk: number;
  valueAtRiskUsd: number;
  recommendedAction: ExpiryAction;
  riskLevel: RiskLevel;
}

/** Batch slice included in a redistribution transfer proposal. */
export interface TransferBatchAllocation {
  batchId: string;
  batchNumber: string;
  quantity: number;
  expiryDate: string;
  daysRemainingOnArrival: number;
}

/** Ranked cross-facility transfer recommendation requiring human approval. */
export interface TransferProposal {
  id: string;
  medicineId: string;
  medicineName: string;
  medicineAlias: string;
  unit: string;
  fromFacilityId: string;
  fromFacilityName: string;
  toFacilityId: string;
  toFacilityName: string;
  quantity: number;
  batches: TransferBatchAllocation[];
  distanceKm: number;
  transitHours: number;
  transitDays: number;
  estimatedCostUsd: number;
  recipientDaysBefore: number;
  recipientDaysAfter: number;
  donorStockBefore: number;
  donorStockAfter: number;
  donorSafetyBufferUnits: number;
  expiryUnitsSaved: number;
  priorityScore: number;
  status: ApprovalStatus;
  reviewedBy?: string;
  reviewedByRole?: UserRole;
  reviewedAt?: string;
  reviewNote?: string;
}

/** Deterministic purchase order recommendation accounting for incoming transfers. */
export interface ProcurementRecommendation {
  id: string;
  facilityId: string;
  facilityName: string;
  medicineId: string;
  medicineName: string;
  medicineAlias: string;
  unit: string;
  currentStock: number;
  incomingTransferUnits: number;
  averageDailyDemand: number;
  leadTimeDays: number;
  safetyStockDays: number;
  reorderPointUnits: number;
  netAvailableAfterLeadTime: number;
  reorderQuantity: number;
  reorderByDate: string | null;
  urgency: RiskLevel;
  estimatedCostUsd: number;
  status: ApprovalStatus;
  reviewedBy?: string;
  reviewedByRole?: UserRole;
  reviewedAt?: string;
  reviewNote?: string;
}

/** Unified risk alert row rendered in Dashboard & Expiry intelligence views. */
export interface RiskAlert {
  id: string;
  type: 'stockout' | 'expiry';
  facilityId: string;
  facilityName: string;
  facilityCode: string;
  medicineId: string;
  medicineName: string;
  medicineAlias: string;
  category: string;
  unit: string;
  riskLevel: RiskLevel;
  currentStock: number;
  averageDailyDemand: number;
  daysUntilStockout: number;
  projectedStockoutDate: string | null;
  trend: TrendLabel;
  unitsAtExpiryRisk: number;
  nearestExpiryDate: string | null;
  candidateTransferCount: number;
  summaryLine: string;
}

/** Decision record saved locally or in Firestore for a transfer/procurement approval. */
export interface DecisionRecord {
  entityId: string;
  entityType: 'transfer' | 'procurement';
  status: ApprovalStatus;
  reviewedByUid: string;
  reviewedByName: string;
  reviewedByRole: UserRole;
  facilityId: string;
  note: string;
  updatedAtIso: string;
}

/** Immutable audit log entry for every approval or rejection. */
export interface AuditLogEntry {
  id: string;
  entityType: 'transfer' | 'procurement';
  entityId: string;
  action: 'approved' | 'rejected';
  summary: string;
  facilityId: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  note: string;
  timestampIso: string;
}

/** Ranked advisory action item inside structured Gemini explanation. */
export const RecommendedActionSchema = z.object({
  rank: z.number().int().min(1).max(10),
  action: z.string().min(3).max(400),
  expectedImpact: z.string().min(3).max(300),
  ownerRole: z.string().min(2).max(80),
});

/** Strict Zod schema validating Gemini structured JSON output. */
export const AIExplanationPayloadSchema = z.object({
  summary: z.string().min(10).max(1200),
  rootCauses: z.array(z.string().min(3).max(350)).min(1).max(6),
  affectedFacilities: z.array(z.string().min(1).max(120)).max(10),
  recommendedActions: z.array(RecommendedActionSchema).min(1).max(6),
  confidence: z.enum(['high', 'medium', 'low']),
  caveats: z.array(z.string().min(3).max(350)).min(1).max(6),
});

export type AIExplanationPayload = z.infer<typeof AIExplanationPayloadSchema>;

/** Full AI explanation envelope carrying provenance and advisory metadata. */
export interface AIExplanation extends AIExplanationPayload {
  cacheKey: string;
  source: ExplanationSource;
  generatedAtIso: string;
  fallbackReason?: string;
}

/** Zod schema for user review note inputs (length-limited, stripped of unsafe chars). */
export const ReviewNoteSchema = z
  .string()
  .trim()
  .max(280, 'Review note must be 280 characters or fewer.');

/** Zod schema for Ask MediFlow natural-language questions. */
export const AskQuestionSchema = z
  .string()
  .trim()
  .min(3, 'Please enter at least 3 characters.')
  .max(300, 'Question must be 300 characters or fewer.');

/** Compact facility-medicine summary sent to Gemini (never raw 90-day arrays). */
export interface CompactMedicineContext {
  medicineAlias: string;
  medicineName: string;
  unit: string;
  facilities: {
    code: string;
    name: string;
    currentStock: number;
    avgDailyDemand: number;
    trend: TrendLabel;
    daysUntilStockout: number | null;
    riskLevel: RiskLevel;
    unitsAtExpiryRisk: number;
    nearestExpiryDate: string | null;
  }[];
  candidateTransfers: {
    id: string;
    from: string;
    to: string;
    quantity: number;
    transitHours: number;
    expiryUnitsSaved: number;
    donorStockAfter: number;
    donorSafetyBuffer: number;
    recipientDaysBefore: number;
    recipientDaysAfter: number;
    status: ApprovalStatus;
  }[];
  procurements: {
    facility: string;
    reorderQuantity: number;
    reorderByDate: string | null;
    leadTimeDays: number;
    incomingTransferUnits: number;
    urgency: RiskLevel;
  }[];
}
