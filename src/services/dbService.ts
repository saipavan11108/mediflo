import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  AIExplanation,
  AIExplanationPayload,
  AuditLogEntry,
  DecisionRecord,
  Facility,
  UserProfile,
  UserRole,
} from '../types';
import { AIExplanationPayloadSchema } from '../types';
import {
  AI_DAILY_USER_CAP,
  BOOTSTRAPPED_ADMIN_EMAIL,
  FIRESTORE_MAX_QUERY_LIMIT,
  SIMULATED_REFERENCE_DATE,
} from '../utils/constants';
import { AppError, AppErrorCode, type FirestoreErrorInfo, OperationType } from '../utils/errors';
import { isSafeDocumentId, sanitizePlainText } from '../utils/sanitize';
import { auth, db } from './firebase';

/**
 * Wrap any Firestore failure with structured diagnostic metadata and throw a clean Error
 * without dumping credentials or tokens to the console.
 *
 * @param error Original thrown Firestore error.
 * @param operationType Type of Firestore operation attempted.
 * @param path Target collection or document path.
 */
export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Convert a Firestore Timestamp or string into a safe ISO-8601 timestamp string.
 *
 * @param value Firestore field value.
 * @returns ISO string.
 */
function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return new Date().toISOString();
}

/**
 * Ensure a verified Firebase Auth user has a corresponding RBAC profile in `/users/{uid}`
 * and isolated email document in `/users/{uid}/private/contact`.
 * Bootstrapped admin receives `admin` role on first creation; all other new users default
 * to `pharmacist` assigned to Facility A (`fac-a`) to prevent self-assigned escalation.
 *
 * @param uid Firebase Auth UID.
 * @param displayName Safe user display name.
 * @param email Verified user email.
 * @returns Loaded or newly created {@link UserProfile}.
 */
export async function ensureUserProfile(
  uid: string,
  displayName: string,
  email: string,
): Promise<UserProfile> {
  if (!isSafeDocumentId(uid)) {
    throw new AppError({
      code: AppErrorCode.VALIDATION_ERROR,
      message: 'Invalid user identifier.',
    });
  }

  const profilePath = `users/${uid}`;
  const privatePath = `users/${uid}/private/contact`;
  const safeName = sanitizePlainText(displayName || 'Clinical User', 80) || 'Clinical User';
  const safeEmail = sanitizePlainText(email, 254);

  try {
    const profileRef = doc(db, 'users', uid);
    const snap = await getDoc(profileRef);

    if (snap.exists()) {
      const data = snap.data();
      const role: UserRole =
        data.role === 'admin' || data.role === 'supply_manager' || data.role === 'pharmacist'
          ? data.role
          : 'pharmacist';
      const facilityId =
        typeof data.facilityId === 'string' && data.facilityId !== 'all' ? data.facilityId : null;
      return {
        uid,
        displayName: typeof data.displayName === 'string' ? data.displayName : safeName,
        email: safeEmail,
        role,
        facilityId,
        isLiveAuth: true,
      };
    }

    const isBootstrap = safeEmail.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const initialRole: UserRole = isBootstrap ? 'admin' : 'pharmacist';
    const initialFacility = isBootstrap ? 'all' : 'fac-a';

    const batch = writeBatch(db);
    batch.set(profileRef, {
      uid,
      displayName: safeName,
      role: initialRole,
      facilityId: initialFacility,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (safeEmail.length >= 3) {
      batch.set(doc(db, 'users', uid, 'private', 'contact'), {
        uid,
        email: safeEmail,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    return {
      uid,
      displayName: safeName,
      email: safeEmail,
      role: initialRole,
      facilityId: initialFacility === 'all' ? null : initialFacility,
      isLiveAuth: true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${profilePath} | ${privatePath}`);
  }
}

/**
 * Update the current user's assigned facility or (Admin only) role in Firestore.
 *
 * @param uid Target user UID.
 * @param updates Allowed profile updates.
 */
export async function updateUserRoleOrFacility(
  uid: string,
  updates: { role?: UserRole; facilityId?: string; displayName?: string },
): Promise<void> {
  if (!isSafeDocumentId(uid)) {
    throw new AppError({
      code: AppErrorCode.VALIDATION_ERROR,
      message: 'Invalid user ID.',
    });
  }
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.role) {
      payload.role = updates.role;
    }
    if (updates.facilityId) {
      payload.facilityId = updates.facilityId;
    }
    if (updates.displayName) {
      payload.displayName = sanitizePlainText(updates.displayName, 80);
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Load all persisted approval/rejection decisions from Firestore using a scoped,
 * bounded query (quota protection).
 *
 * @param maxResults Upper limit on fetched records.
 * @returns Map of entityId -> {@link DecisionRecord}.
 */
export async function fetchDecisions(
  maxResults: number = FIRESTORE_MAX_QUERY_LIMIT,
): Promise<Map<string, DecisionRecord>> {
  const safeLimit = Math.min(FIRESTORE_MAX_QUERY_LIMIT, Math.max(1, Math.trunc(maxResults)));
  const path = 'decisions';
  try {
    const q = query(
      collection(db, path),
      where('networkScope', '==', 'simulated'),
      orderBy(documentId()),
      limit(safeLimit),
    );
    const snap = await getDocs(q);
    const map = new Map<string, DecisionRecord>();
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      if (
        (d.entityType === 'transfer' || d.entityType === 'procurement') &&
        (d.status === 'approved' || d.status === 'rejected')
      ) {
        map.set(docSnap.id, {
          entityId: docSnap.id,
          entityType: d.entityType,
          status: d.status,
          reviewedByUid: String(d.reviewedByUid ?? ''),
          reviewedByName: String(d.reviewedByName ?? 'Staff'),
          reviewedByRole:
            d.reviewedByRole === 'admin' ||
            d.reviewedByRole === 'supply_manager' ||
            d.reviewedByRole === 'pharmacist'
              ? d.reviewedByRole
              : 'pharmacist',
          facilityId: String(d.facilityId ?? 'fac-a'),
          note: String(d.note ?? ''),
          updatedAtIso: toIsoString(d.updatedAt),
        });
      }
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Atomically persist a human approval/rejection decision AND its immutable paired
 * audit log entry inside a single Firestore write batch (enforced by `existsAfter` rule).
 *
 * @param params Decision and audit metadata.
 * @returns Saved decision and audit log entries.
 */
export async function recordDecisionWithAudit(params: {
  entityId: string;
  entityType: 'transfer' | 'procurement';
  action: 'approved' | 'rejected';
  summary: string;
  facilityId: string;
  actor: UserProfile;
  note: string;
  isRevision?: boolean;
}): Promise<{ decision: DecisionRecord; auditEntry: AuditLogEntry }> {
  const { entityId, entityType, action, facilityId, actor, isRevision } = params;
  if (!isSafeDocumentId(entityId) || !isSafeDocumentId(actor.uid)) {
    throw new AppError({
      code: AppErrorCode.VALIDATION_ERROR,
      message: 'Invalid identifier for decision record.',
    });
  }

  const safeNote = sanitizePlainText(params.note, 280);
  const safeSummary = sanitizePlainText(params.summary, 300) || `${entityType} ${action}`;
  const safeActorName = sanitizePlainText(actor.displayName, 80) || 'Staff';
  const auditLogId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const nowIso = new Date().toISOString();

  const batch = writeBatch(db);
  const auditRef = doc(db, 'auditLogs', auditLogId);
  const decisionRef = doc(db, 'decisions', entityId);

  batch.set(auditRef, {
    id: auditLogId,
    entityType,
    entityId,
    action,
    summary: safeSummary,
    facilityId,
    actorUid: actor.uid,
    actorName: safeActorName,
    actorRole: actor.role,
    note: safeNote,
    networkScope: 'simulated',
    createdAt: serverTimestamp(),
  });

  if (isRevision) {
    batch.update(decisionRef, {
      status: action,
      reviewedByUid: actor.uid,
      reviewedByName: safeActorName,
      reviewedByRole: actor.role,
      auditLogId,
      note: safeNote,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(decisionRef, {
      entityId,
      entityType,
      status: action,
      facilityId,
      reviewedByUid: actor.uid,
      reviewedByName: safeActorName,
      reviewedByRole: actor.role,
      auditLogId,
      note: safeNote,
      networkScope: 'simulated',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      isRevision ? OperationType.UPDATE : OperationType.CREATE,
      `decisions/${entityId}`,
    );
  }

  return {
    decision: {
      entityId,
      entityType,
      status: action,
      reviewedByUid: actor.uid,
      reviewedByName: safeActorName,
      reviewedByRole: actor.role,
      facilityId,
      note: safeNote,
      updatedAtIso: nowIso,
    },
    auditEntry: {
      id: auditLogId,
      entityType,
      entityId,
      action,
      summary: safeSummary,
      facilityId,
      actorUid: actor.uid,
      actorName: safeActorName,
      actorRole: actor.role,
      note: safeNote,
      timestampIso: nowIso,
    },
  };
}

/**
 * Fetch bounded, deterministic audit log entries from Firestore (newest first).
 *
 * @param maxResults Maximum entries to return (capped at 100).
 * @returns Sorted array of immutable {@link AuditLogEntry} items.
 */
export async function fetchAuditLogs(
  maxResults: number = FIRESTORE_MAX_QUERY_LIMIT,
): Promise<AuditLogEntry[]> {
  const safeLimit = Math.min(FIRESTORE_MAX_QUERY_LIMIT, Math.max(1, Math.trunc(maxResults)));
  const path = 'auditLogs';
  try {
    const q = query(
      collection(db, path),
      where('networkScope', '==', 'simulated'),
      orderBy(documentId(), 'desc'),
      limit(safeLimit),
    );
    const snap = await getDocs(q);
    const rows: AuditLogEntry[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      rows.push({
        id: docSnap.id,
        entityType: d.entityType === 'procurement' ? 'procurement' : 'transfer',
        entityId: String(d.entityId ?? ''),
        action: d.action === 'rejected' ? 'rejected' : 'approved',
        summary: String(d.summary ?? ''),
        facilityId: String(d.facilityId ?? 'fac-a'),
        actorUid: String(d.actorUid ?? ''),
        actorName: String(d.actorName ?? 'Staff'),
        actorRole:
          d.actorRole === 'admin' ||
          d.actorRole === 'supply_manager' ||
          d.actorRole === 'pharmacist'
            ? d.actorRole
            : 'pharmacist',
        note: String(d.note ?? ''),
        timestampIso: toIsoString(d.createdAt),
      });
    });
    return rows.sort((a, b) => b.timestampIso.localeCompare(a.timestampIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Read a cached structured AI explanation from Firestore by its deterministic hash key.
 * Returns null on cache miss or if the user is not signed in.
 *
 * @param cacheKey Deterministic hash key matching `^[a-zA-Z0-9_-]{1,128}$`.
 * @returns Validated {@link AIExplanation} or null.
 */
export async function getCachedAIExplanation(cacheKey: string): Promise<AIExplanation | null> {
  if (!auth.currentUser || !isSafeDocumentId(cacheKey)) {
    return null;
  }
  try {
    const snap = await getDoc(doc(db, 'aiCache', cacheKey));
    if (!snap.exists()) {
      return null;
    }
    const raw = snap.data();
    const parsed = AIExplanationPayloadSchema.safeParse({
      summary: raw.summary,
      rootCauses: raw.rootCauses,
      affectedFacilities: raw.affectedFacilities,
      recommendedActions: raw.recommendedActions,
      confidence: raw.confidence,
      caveats: raw.caveats,
    });
    if (!parsed.success) {
      return null;
    }
    return {
      ...parsed.data,
      cacheKey,
      source: 'cache',
      generatedAtIso: toIsoString(raw.createdAt),
    };
  } catch {
    // Non-fatal: cache lookup misses fall through to live generation or local memory cache.
    return null;
  }
}

/**
 * Persist a validated Gemini AI explanation into Firestore under its deterministic hash key.
 * Uses native maps and arrays (never JSON.stringify) with strict length bounds.
 *
 * @param cacheKey Deterministic hash key.
 * @param payload Validated structured AI explanation.
 */
export async function saveCachedAIExplanation(
  cacheKey: string,
  payload: AIExplanationPayload,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || !isSafeDocumentId(cacheKey) || !isSafeDocumentId(uid)) {
    return;
  }
  const path = `aiCache/${cacheKey}`;
  try {
    await setDoc(doc(db, 'aiCache', cacheKey), {
      cacheKey,
      ownerUid: uid,
      summary: sanitizePlainText(payload.summary, 1200),
      rootCauses: payload.rootCauses.slice(0, 6).map((s) => sanitizePlainText(s, 350)),
      affectedFacilities: payload.affectedFacilities
        .slice(0, 10)
        .map((s) => sanitizePlainText(s, 120)),
      recommendedActions: payload.recommendedActions.slice(0, 6).map((a, idx) => ({
        rank: Math.min(10, Math.max(1, Math.trunc(a.rank || idx + 1))),
        action: sanitizePlainText(a.action, 400),
        expectedImpact: sanitizePlainText(a.expectedImpact, 300),
        ownerRole: sanitizePlainText(a.ownerRole, 80),
      })),
      confidence: payload.confidence,
      caveats: payload.caveats.slice(0, 6).map((s) => sanitizePlainText(s, 350)),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal: if another staff member cached the same immutable key first, silently ignore.
    void path;
  }
}

/**
 * Increment the authenticated user's per-day AI call counter in Firestore, enforcing
 * {@link AI_DAILY_USER_CAP}. Throws a RATE_LIMITED {@link AppError} when exceeded.
 *
 * @param dateKey UTC date string YYYY-MM-DD.
 * @returns Updated daily count for the user.
 */
export async function incrementDailyAIUsage(dateKey: string): Promise<number> {
  const uid = auth.currentUser?.uid;
  if (!uid || !isSafeDocumentId(uid)) {
    return 0;
  }
  const usageId = `${uid}_${dateKey}`;
  const ref = doc(db, 'aiUsage', usageId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerUid: uid,
        dateKey,
        count: 1,
        updatedAt: serverTimestamp(),
      });
      return 1;
    }
    const current = typeof snap.data().count === 'number' ? snap.data().count : 0;
    if (current >= AI_DAILY_USER_CAP) {
      throw new AppError({
        code: AppErrorCode.RATE_LIMITED,
        message: 'Daily AI explanation cap reached.',
        userMessage: `Daily AI limit of ${AI_DAILY_USER_CAP} live calls reached. Cached explanations and deterministic fallback remain available.`,
        statusCode: 429,
      });
    }
    const next = current + 1;
    await updateDoc(ref, {
      count: next,
      updatedAt: serverTimestamp(),
    });
    return next;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    return 0;
  }
}

/**
 * Check whether the one-time simulated facilities sentinel already exists in Firestore.
 *
 * @returns True if seeded.
 */
export async function isNetworkSeeded(): Promise<boolean> {
  if (!auth.currentUser) {
    return false;
  }
  try {
    const snap = await getDoc(doc(db, 'meta', 'seed_status'));
    return snap.exists();
  } catch {
    return false;
  }
}

/**
 * One-time admin-only action to write the 3 simulated facility summary documents
 * and the sentinel document to Firestore (4 writes total — strictly quota-safe).
 *
 * @param facilities Simulated facilities array (A, B, C).
 * @param medicineCount Number of simulated medicines in the deterministic catalog.
 */
export async function seedFacilitiesOnce(
  facilities: readonly Facility[],
  medicineCount: number,
): Promise<{ alreadySeeded: boolean }> {
  const uid = auth.currentUser?.uid;
  if (!uid || !isSafeDocumentId(uid)) {
    throw new AppError({
      code: AppErrorCode.UNAUTHORIZED,
      message: 'Sign in with an admin account to seed Firestore.',
    });
  }
  const sentinelRef = doc(db, 'meta', 'seed_status');
  try {
    const existingSentinel = await getDoc(sentinelRef);
    if (existingSentinel.exists()) {
      return { alreadySeeded: true };
    }

    const batch = writeBatch(db);
    for (const fac of facilities.slice(0, 10)) {
      batch.set(doc(db, 'facilities', fac.id), {
        id: fac.id,
        code: sanitizePlainText(fac.code, 8),
        name: sanitizePlainText(fac.name, 120),
        region: sanitizePlainText(fac.region, 80),
        bedCount: Math.max(1, Math.min(5000, Math.trunc(fac.bedCount))),
        coldChainCapable: Boolean(fac.coldChainCapable),
        networkScope: 'simulated',
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(sentinelRef, {
      seededByUid: uid,
      facilityCount: facilities.length,
      medicineCount,
      referenceDate: SIMULATED_REFERENCE_DATE,
      seededAt: serverTimestamp(),
    });
    await batch.commit();
    return { alreadySeeded: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'meta/seed_status');
  }
}
