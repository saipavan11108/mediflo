import { describe, expect, it, vi } from 'vitest';
import { AppError, OperationType } from '../../utils/errors';

const mocks = vi.hoisted(() => ({
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  batchSet: vi.fn(),
  batchUpdate: vi.fn(),
  batchCommit: vi.fn(),
  currentUser: {
    uid: 'user_123',
    email: 'staff@example.com',
    emailVerified: true,
    isAnonymous: false,
    tenantId: null,
    providerData: [{ providerId: 'google.com', email: 'staff@example.com' }],
  } as Record<string, unknown> | null,
}));

vi.mock('../../services/firebase', () => ({
  db: { __mock: true },
  auth: {
    get currentUser() {
      return mocks.currentUser;
    },
  },
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, name) => ({ path: name })),
  doc: vi.fn((_db, ...segs: string[]) => ({ path: segs.join('/') })),
  documentId: vi.fn(() => '__name__'),
  where: vi.fn((...args: unknown[]) => ({ where: args })),
  orderBy: vi.fn((...args: unknown[]) => ({ orderBy: args })),
  limit: vi.fn((n: number) => ({ limit: n })),
  query: vi.fn((...args: unknown[]) => ({ query: args })),
  serverTimestamp: vi.fn(() => 'SERVER_TS'),
  Timestamp: class MockTimestamp {
    toDate() {
      return new Date('2026-12-08T12:00:00.000Z');
    }
  },
  getDoc: mocks.getDoc,
  getDocs: mocks.getDocs,
  setDoc: mocks.setDoc,
  updateDoc: mocks.updateDoc,
  writeBatch: vi.fn(() => ({
    set: mocks.batchSet,
    update: mocks.batchUpdate,
    commit: mocks.batchCommit,
  })),
}));

import {
  ensureUserProfile,
  fetchAuditLogs,
  fetchDecisions,
  getCachedAIExplanation,
  handleFirestoreError,
  incrementDailyAIUsage,
  isNetworkSeeded,
  recordDecisionWithAudit,
  saveCachedAIExplanation,
  seedFacilitiesOnce,
} from '../../services/dbService';
import { SEED_FACILITIES } from '../../data/seedData';

describe('dbService (/services/dbService)', () => {
  it('wraps Firestore permission failures as structured JSON via handleFirestoreError', () => {
    expect(() =>
      handleFirestoreError(new Error('Missing or insufficient permissions'), OperationType.LIST, 'decisions'),
    ).toThrow(/"operationType":"list"/);
  });

  it('returns existing user profile from /users/{uid} or defaults new non-admin to pharmacist', async () => {
    mocks.getDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        displayName: 'Elena Vance',
        role: 'supply_manager',
        facilityId: 'all',
      }),
    });
    const existing = await ensureUserProfile('user_123', 'Elena', 'staff@example.com');
    expect(existing.role).toBe('supply_manager');
    expect(existing.facilityId).toBeNull();

    mocks.getDoc.mockResolvedValueOnce({ exists: () => false });
    mocks.batchCommit.mockResolvedValueOnce(undefined);
    const created = await ensureUserProfile('user_456', 'New User', 'new@example.com');
    expect(created.role).toBe('pharmacist');
    expect(created.facilityId).toBe('fac-a');
  });

  it('atomically batches decision + audit log writes in recordDecisionWithAudit', async () => {
    mocks.batchSet.mockClear();
    mocks.batchCommit.mockResolvedValueOnce(undefined);
    const res = await recordDecisionWithAudit({
      entityId: 'trf_med-x_fac-b_to_fac-a',
      entityType: 'transfer',
      action: 'approved',
      summary: 'Approved transfer of 22 packs MED-X',
      facilityId: 'fac-a',
      actor: {
        uid: 'user_123',
        displayName: 'Elena Vance',
        email: 'staff@example.com',
        role: 'supply_manager',
        facilityId: null,
        isLiveAuth: true,
      },
      note: 'Verified lot expiry',
    });

    expect(mocks.batchSet).toHaveBeenCalledTimes(2);
    expect(res.decision.status).toBe('approved');
    expect(res.auditEntry.action).toBe('approved');
  });

  it('rejects unsafe document IDs before touching Firestore', async () => {
    await expect(
      recordDecisionWithAudit({
        entityId: '../evil/path',
        entityType: 'transfer',
        action: 'approved',
        summary: 'Bad ID',
        facilityId: 'fac-a',
        actor: {
          uid: 'user_123',
          displayName: 'Elena',
          email: 'e@example.com',
          role: 'admin',
          facilityId: null,
          isLiveAuth: true,
        },
        note: '',
      }),
    ).rejects.toBeInstanceOf(AppError);
  });

  it('fetches bounded decisions and audit logs safely', async () => {
    mocks.getDocs.mockResolvedValueOnce({
      forEach: (cb: (snap: { id: string; data: () => Record<string, unknown> }) => void) => {
        cb({
          id: 'trf_1',
          data: () => ({
            entityType: 'transfer',
            status: 'approved',
            reviewedByUid: 'user_123',
            reviewedByName: 'Elena',
            reviewedByRole: 'supply_manager',
            facilityId: 'fac-a',
            note: 'OK',
            updatedAt: '2026-12-08T10:00:00Z',
          }),
        });
      },
    });
    const decisions = await fetchDecisions(25);
    expect(decisions.get('trf_1')?.status).toBe('approved');

    mocks.getDocs.mockResolvedValueOnce({
      forEach: (cb: (snap: { id: string; data: () => Record<string, unknown> }) => void) => {
        cb({
          id: 'aud_1',
          data: () => ({
            entityType: 'transfer',
            entityId: 'trf_1',
            action: 'approved',
            summary: 'Approved transfer',
            facilityId: 'fac-a',
            actorUid: 'user_123',
            actorName: 'Elena',
            actorRole: 'supply_manager',
            note: 'OK',
            createdAt: '2026-12-08T10:00:00Z',
          }),
        });
      },
    });
    const logs = await fetchAuditLogs(25);
    expect(logs).toHaveLength(1);
    expect(logs[0].entityId).toBe('trf_1');
  });

  it('reads/writes validated AI cache and enforces daily AI usage cap', async () => {
    mocks.getDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        summary: 'Valid cached summary explaining MED-X shortage at Facility A.',
        rootCauses: ['Low stock at Facility A'],
        affectedFacilities: ['Facility A'],
        recommendedActions: [
          {
            rank: 1,
            action: 'Approve transfer',
            expectedImpact: 'Adds 17 days cover',
            ownerRole: 'Supply Manager',
          },
        ],
        confidence: 'high',
        caveats: ['Simulated data only'],
        createdAt: '2026-12-08T12:00:00Z',
      }),
    });
    const cached = await getCachedAIExplanation('alert_abc123_0040');
    expect(cached?.source).toBe('cache');

    mocks.setDoc.mockResolvedValueOnce(undefined);
    await saveCachedAIExplanation('alert_abc123_0040', {
      summary: 'Valid cached summary explaining MED-X shortage at Facility A.',
      rootCauses: ['Low stock'],
      affectedFacilities: ['Facility A'],
      recommendedActions: [
        { rank: 1, action: 'Approve transfer', expectedImpact: 'Adds cover', ownerRole: 'Admin' },
      ],
      confidence: 'high',
      caveats: ['Simulated data'],
    });
    expect(mocks.setDoc).toHaveBeenCalled();

    // At cap -> throws RATE_LIMITED AppError
    mocks.getDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ count: 40 }),
    });
    await expect(incrementDailyAIUsage('2026-12-08')).rejects.toBeInstanceOf(AppError);

    // Seed check & one-time guard
    mocks.getDoc.mockResolvedValueOnce({ exists: () => true });
    expect(await isNetworkSeeded()).toBe(true);
    mocks.getDoc.mockResolvedValueOnce({ exists: () => true });
    expect(await seedFacilitiesOnce(SEED_FACILITIES, 9)).toEqual({ alreadySeeded: true });
  });
});
