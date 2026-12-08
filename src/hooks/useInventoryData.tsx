import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createSeedDataset, type SeedDataset } from '../data/seedData';
import {
  fetchAuditLogs,
  fetchDecisions,
  isNetworkSeeded,
  recordDecisionWithAudit,
  seedFacilitiesOnce,
} from '../services/dbService';
import type {
  AuditLogEntry,
  DecisionRecord,
  ProcurementRecommendation,
  TransferProposal,
} from '../types';
import { ReviewNoteSchema } from '../types';
import {
  LOCAL_STORAGE_AUDIT_KEY,
  LOCAL_STORAGE_DECISIONS_KEY,
} from '../utils/constants';
import { AppError, AppErrorCode, getSafeUserErrorMessage } from '../utils/errors';
import { canApproveProcurement, canApproveTransfer, canSeedDatabase } from '../utils/rbac';
import { sanitizePlainText } from '../utils/sanitize';
import { useAuth } from './useAuth';
import {
  useInventoryIntelligence,
  type InventoryIntelligenceOutput,
} from './useInventoryIntelligence';

interface InventoryContextValue {
  dataset: SeedDataset;
  intelligence: InventoryIntelligenceOutput;
  auditLogs: AuditLogEntry[];
  isLoading: boolean;
  isSubmitting: boolean;
  isSeededInFirestore: boolean;
  error: string | null;
  statusBanner: string | null;
  submitTransferDecision: (
    proposal: TransferProposal,
    action: 'approved' | 'rejected',
    note: string,
  ) => Promise<void>;
  submitProcurementDecision: (
    po: ProcurementRecommendation,
    action: 'approved' | 'rejected',
    note: string,
  ) => Promise<void>;
  triggerFirestoreSeed: () => Promise<void>;
  resetLocalDemoDecisions: () => void;
  reloadFromFirestore: () => Promise<void>;
  clearMessages: () => void;
}

const InventoryContext = createContext<InventoryContextValue | null>(null);

function loadLocalDecisions(): Map<string, DecisionRecord> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return new Map();
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_DECISIONS_KEY);
    if (!raw) {
      return new Map();
    }
    const list = JSON.parse(raw) as DecisionRecord[];
    return new Map(list.map((d) => [d.entityId, d]));
  } catch {
    return new Map();
  }
}

function saveLocalDecisions(map: Map<string, DecisionRecord>): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(
      LOCAL_STORAGE_DECISIONS_KEY,
      JSON.stringify(Array.from(map.values())),
    );
  } catch {
    // Ignore storage quota issues safely
  }
}

function loadLocalAuditLogs(): AuditLogEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_AUDIT_KEY);
    return raw ? (JSON.parse(raw) as AuditLogEntry[]) : [];
  } catch {
    return [];
  }
}

function saveLocalAuditLogs(logs: AuditLogEntry[]): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(LOCAL_STORAGE_AUDIT_KEY, JSON.stringify(logs.slice(0, 100)));
  } catch {
    // Ignore storage quota issues safely
  }
}

/**
 * Shared supply-chain data provider connecting the deterministic simulated dataset,
 * memoized `/domain` intelligence, and Firestore persistence when signed in with Google.
 */
export function InventoryProvider({ children }: { children: ReactNode }) {
  const { user, authReady } = useAuth();
  const dataset = useMemo(() => createSeedDataset(), []);

  const [decisions, setDecisions] = useState<Map<string, DecisionRecord>>(() =>
    loadLocalDecisions(),
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => loadLocalAuditLogs());
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSeededInFirestore, setIsSeededInFirestore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const isLiveAuth = Boolean(user?.isLiveAuth);
  const userUid = user?.uid ?? '';

  const reloadFromFirestore = useCallback(async () => {
    if (!authReady || !isLiveAuth || !userUid) {
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [remoteDecisions, remoteLogs, seeded] = await Promise.all([
        fetchDecisions(),
        fetchAuditLogs(),
        isNetworkSeeded(),
      ]);
      setDecisions(remoteDecisions);
      setAuditLogs(remoteLogs);
      setIsSeededInFirestore(seeded);
    } catch (err: unknown) {
      setError(getSafeUserErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  }, [authReady, isLiveAuth, userUid]);

  useEffect(() => {
    if (!authReady) {
      return;
    }
    if (isLiveAuth && userUid) {
      void reloadFromFirestore();
    } else {
      setDecisions(loadLocalDecisions());
      setAuditLogs(loadLocalAuditLogs());
      setIsSeededInFirestore(false);
      setError(null);
    }
  }, [authReady, isLiveAuth, userUid, reloadFromFirestore]);

  const intelligence = useInventoryIntelligence({
    facilities: dataset.facilities,
    medicines: dataset.medicines,
    batches: dataset.batches,
    consumption: dataset.consumption,
    transportMatrix: dataset.transportMatrix,
    decisions,
    referenceDate: dataset.referenceDate,
  });

  const submitTransferDecision = useCallback(
    async (proposal: TransferProposal, action: 'approved' | 'rejected', rawNote: string) => {
      if (!user || !canApproveTransfer(user)) {
        throw new AppError({
          code: AppErrorCode.FORBIDDEN,
          message: 'Insufficient role permissions for transfer decisions.',
          userMessage: 'Only Supply Managers and System Admins can approve or reject transfers.',
        });
      }

      const parsedNote = ReviewNoteSchema.safeParse(rawNote);
      if (!parsedNote.success) {
        throw new AppError({
          code: AppErrorCode.VALIDATION_ERROR,
          message: parsedNote.error.issues[0]?.message ?? 'Invalid review note.',
        });
      }

      const safeNote = sanitizePlainText(parsedNote.data, 280);
      const summary = `${action === 'approved' ? 'Approved' : 'Rejected'} transfer of ${proposal.quantity} ${proposal.unit} ${proposal.medicineAlias} (${proposal.fromFacilityName} -> ${proposal.toFacilityName})`;
      const isRevision = decisions.has(proposal.id);

      setIsSubmitting(true);
      setError(null);
      try {
        if (user.isLiveAuth) {
          const { decision, auditEntry } = await recordDecisionWithAudit({
            entityId: proposal.id,
            entityType: 'transfer',
            action,
            summary,
            facilityId: proposal.toFacilityId,
            actor: user,
            note: safeNote,
            isRevision,
          });
          setDecisions((prev) => {
            const next = new Map(prev);
            next.set(decision.entityId, decision);
            return next;
          });
          setAuditLogs((prev) => [auditEntry, ...prev]);
          setStatusBanner(`Recorded in Firestore audit log: ${summary}.`);
        } else {
          const nowIso = new Date().toISOString();
          const decision: DecisionRecord = {
            entityId: proposal.id,
            entityType: 'transfer',
            status: action,
            reviewedByUid: user.uid,
            reviewedByName: user.displayName,
            reviewedByRole: user.role,
            facilityId: proposal.toFacilityId,
            note: safeNote,
            updatedAtIso: nowIso,
          };
          const auditEntry: AuditLogEntry = {
            id: `sim_aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            entityType: 'transfer',
            entityId: proposal.id,
            action,
            summary,
            facilityId: proposal.toFacilityId,
            actorUid: user.uid,
            actorName: user.displayName,
            actorRole: user.role,
            note: safeNote,
            timestampIso: nowIso,
          };
          setDecisions((prev) => {
            const next = new Map(prev);
            next.set(decision.entityId, decision);
            saveLocalDecisions(next);
            return next;
          });
          setAuditLogs((prev) => {
            const next = [auditEntry, ...prev];
            saveLocalAuditLogs(next);
            return next;
          });
          setStatusBanner(`Recorded in local sandbox preview: ${summary}. Sign in with Google to sync to Firestore.`);
        }
      } catch (err: unknown) {
        const msg = getSafeUserErrorMessage(err);
        setError(msg);
        throw err;
      } finally {
        setIsSubmitting(false);
      }
    },
    [user, decisions],
  );

  const submitProcurementDecision = useCallback(
    async (
      po: ProcurementRecommendation,
      action: 'approved' | 'rejected',
      rawNote: string,
    ) => {
      if (!user || !canApproveProcurement(user, po.facilityId)) {
        throw new AppError({
          code: AppErrorCode.FORBIDDEN,
          message: 'Insufficient role permissions for procurement order.',
          userMessage:
            'Only Admins, Supply Managers, or the assigned Facility Pharmacist can approve this purchase order.',
        });
      }

      const parsedNote = ReviewNoteSchema.safeParse(rawNote);
      if (!parsedNote.success) {
        throw new AppError({
          code: AppErrorCode.VALIDATION_ERROR,
          message: parsedNote.error.issues[0]?.message ?? 'Invalid review note.',
        });
      }

      const safeNote = sanitizePlainText(parsedNote.data, 280);
      const summary = `${action === 'approved' ? 'Approved' : 'Rejected'} PO of ${po.reorderQuantity} ${po.unit} ${po.medicineAlias} for ${po.facilityName}`;
      const isRevision = decisions.has(po.id);

      setIsSubmitting(true);
      setError(null);
      try {
        if (user.isLiveAuth) {
          const { decision, auditEntry } = await recordDecisionWithAudit({
            entityId: po.id,
            entityType: 'procurement',
            action,
            summary,
            facilityId: po.facilityId,
            actor: user,
            note: safeNote,
            isRevision,
          });
          setDecisions((prev) => {
            const next = new Map(prev);
            next.set(decision.entityId, decision);
            return next;
          });
          setAuditLogs((prev) => [auditEntry, ...prev]);
          setStatusBanner(`Recorded in Firestore audit log: ${summary}.`);
        } else {
          const nowIso = new Date().toISOString();
          const decision: DecisionRecord = {
            entityId: po.id,
            entityType: 'procurement',
            status: action,
            reviewedByUid: user.uid,
            reviewedByName: user.displayName,
            reviewedByRole: user.role,
            facilityId: po.facilityId,
            note: safeNote,
            updatedAtIso: nowIso,
          };
          const auditEntry: AuditLogEntry = {
            id: `sim_aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            entityType: 'procurement',
            entityId: po.id,
            action,
            summary,
            facilityId: po.facilityId,
            actorUid: user.uid,
            actorName: user.displayName,
            actorRole: user.role,
            note: safeNote,
            timestampIso: nowIso,
          };
          setDecisions((prev) => {
            const next = new Map(prev);
            next.set(decision.entityId, decision);
            saveLocalDecisions(next);
            return next;
          });
          setAuditLogs((prev) => {
            const next = [auditEntry, ...prev];
            saveLocalAuditLogs(next);
            return next;
          });
          setStatusBanner(`Recorded in local sandbox preview: ${summary}. Sign in with Google to sync to Firestore.`);
        }
      } catch (err: unknown) {
        const msg = getSafeUserErrorMessage(err);
        setError(msg);
        throw err;
      } finally {
        setIsSubmitting(false);
      }
    },
    [user, decisions],
  );

  const triggerFirestoreSeed = useCallback(async () => {
    if (!canSeedDatabase(user)) {
      setError('Only an authenticated System Admin can seed simulated facilities to Firestore.');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const result = await seedFacilitiesOnce(dataset.facilities, dataset.medicines.length);
      setIsSeededInFirestore(true);
      setStatusBanner(
        result.alreadySeeded
          ? 'Simulated facility records were already seeded in Firestore.'
          : 'Seeded 3 simulated facilities and sentinel doc to Firestore (4 writes).',
      );
    } catch (err: unknown) {
      setError(getSafeUserErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  }, [user, dataset]);

  const resetLocalDemoDecisions = useCallback(() => {
    if (isLiveAuth) {
      return;
    }
    const empty = new Map<string, DecisionRecord>();
    setDecisions(empty);
    setAuditLogs([]);
    saveLocalDecisions(empty);
    saveLocalAuditLogs([]);
    setStatusBanner('Reset local simulated approvals and preview audit trail.');
  }, [isLiveAuth]);

  const clearMessages = useCallback(() => {
    setError(null);
    setStatusBanner(null);
  }, []);

  const value = useMemo<InventoryContextValue>(
    () => ({
      dataset,
      intelligence,
      auditLogs,
      isLoading,
      isSubmitting,
      isSeededInFirestore,
      error,
      statusBanner,
      submitTransferDecision,
      submitProcurementDecision,
      triggerFirestoreSeed,
      resetLocalDemoDecisions,
      reloadFromFirestore,
      clearMessages,
    }),
    [
      dataset,
      intelligence,
      auditLogs,
      isLoading,
      isSubmitting,
      isSeededInFirestore,
      error,
      statusBanner,
      submitTransferDecision,
      submitProcurementDecision,
      triggerFirestoreSeed,
      resetLocalDemoDecisions,
      reloadFromFirestore,
      clearMessages,
    ],
  );

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>;
}

/**
 * Access shared simulated inventory, computed `/domain` intelligence, and approval mutations.
 */
export function useInventoryData(): InventoryContextValue {
  const ctx = useContext(InventoryContext);
  if (!ctx) {
    throw new Error('useInventoryData must be used inside InventoryProvider.');
  }
  return ctx;
}
