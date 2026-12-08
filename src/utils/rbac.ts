import type { UserProfile, UserRole } from '../types';

/**
 * Human-readable role title.
 *
 * @param role RBAC user role.
 * @returns Display label.
 */
export function getRoleLabel(role: UserRole): string {
  switch (role) {
    case 'admin':
      return 'System Admin';
    case 'supply_manager':
      return 'Supply Manager';
    case 'pharmacist':
      return 'Facility Pharmacist';
  }
}

/**
 * Determine whether a user may approve or reject a cross-facility transfer proposal.
 * Admins and Supply Managers have network-wide transfer authority.
 * Facility Pharmacists may view all proposals but cannot unilaterally approve
 * cross-facility transfers (human-in-the-loop separation of duties).
 *
 * @param user Current user profile (or null if signed out).
 * @returns True when authorized to approve/reject transfer proposals.
 */
export function canApproveTransfer(user: UserProfile | null): boolean {
  if (!user) {
    return false;
  }
  return user.role === 'admin' || user.role === 'supply_manager';
}

/**
 * Determine whether a user may approve or reject a procurement order recommendation.
 * Admins and Supply Managers can approve across all facilities.
 * Facility Pharmacists may approve purchase orders strictly for their own assigned facility.
 *
 * @param user Current user profile.
 * @param targetFacilityId Facility ID receiving the procurement order.
 * @returns True when authorized.
 */
export function canApproveProcurement(
  user: UserProfile | null,
  targetFacilityId: string,
): boolean {
  if (!user) {
    return false;
  }
  if (user.role === 'admin' || user.role === 'supply_manager') {
    return true;
  }
  return user.role === 'pharmacist' && user.facilityId === targetFacilityId;
}

/**
 * Determine whether a user can trigger initial demo dataset seeding into Firestore.
 *
 * @param user Current user profile.
 * @returns True for admins with live Firebase authentication.
 */
export function canSeedDatabase(user: UserProfile | null): boolean {
  return Boolean(user && user.isLiveAuth && user.role === 'admin');
}

/**
 * Structured capability list for displaying the RBAC matrix on the Sign-In page.
 */
export interface RoleCapabilityRow {
  capability: string;
  admin: string;
  supplyManager: string;
  pharmacist: string;
}

export const ROLE_CAPABILITY_MATRIX: RoleCapabilityRow[] = [
  {
    capability: 'View network stockouts & expiry forecasts',
    admin: 'All facilities',
    supplyManager: 'All facilities',
    pharmacist: 'All facilities (read)',
  },
  {
    capability: 'Request AI explanations & Ask MediFlow',
    admin: 'Allowed (capped)',
    supplyManager: 'Allowed (capped)',
    pharmacist: 'Allowed (capped)',
  },
  {
    capability: 'Approve / reject cross-facility transfers',
    admin: 'Allowed',
    supplyManager: 'Allowed',
    pharmacist: 'View only',
  },
  {
    capability: 'Approve / reject procurement orders',
    admin: 'All facilities',
    supplyManager: 'All facilities',
    pharmacist: 'Assigned facility only',
  },
  {
    capability: 'View immutable approval audit trail',
    admin: 'Allowed',
    supplyManager: 'Allowed',
    pharmacist: 'Allowed',
  },
  {
    capability: 'Manage roles & seed simulated Firestore data',
    admin: 'Allowed',
    supplyManager: 'Not permitted',
    pharmacist: 'Not permitted',
  },
];
