import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { UserProfile, UserRole } from '../types';
import { ensureUserProfile, updateUserRoleOrFacility } from '../services/dbService';
import { auth, googleProvider, testFirestoreConnection } from '../services/firebase';
import { getSafeUserErrorMessage } from '../utils/errors';

/** Preset simulated personas for exploring role-based access control without real accounts. */
export const SANDBOX_PERSONAS: Record<string, UserProfile> = {
  supply_manager: {
    uid: 'sandbox_supply_mgr',
    displayName: 'Elena Vance (Demo)',
    email: 'demo.supply@mediflow.simulated',
    role: 'supply_manager',
    facilityId: null,
    isLiveAuth: false,
  },
  admin: {
    uid: 'sandbox_admin',
    displayName: 'Dr. Marcus Chen (Demo)',
    email: 'demo.admin@mediflow.simulated',
    role: 'admin',
    facilityId: null,
    isLiveAuth: false,
  },
  pharmacist_a: {
    uid: 'sandbox_pharm_a',
    displayName: 'Priya Nair · Facility A (Demo)',
    email: 'demo.pharma.a@mediflow.simulated',
    role: 'pharmacist',
    facilityId: 'fac-a',
    isLiveAuth: false,
  },
  pharmacist_b: {
    uid: 'sandbox_pharm_b',
    displayName: 'David Park · Facility B (Demo)',
    email: 'demo.pharma.b@mediflow.simulated',
    role: 'pharmacist',
    facilityId: 'fac-b',
    isLiveAuth: false,
  },
  pharmacist_c: {
    uid: 'sandbox_pharm_c',
    displayName: 'Sofia Rossi · Facility C (Demo)',
    email: 'demo.pharma.c@mediflow.simulated',
    role: 'pharmacist',
    facilityId: 'fac-c',
    isLiveAuth: false,
  },
};

interface AuthContextValue {
  user: UserProfile | null;
  authReady: boolean;
  firestoreOnline: boolean;
  authError: string | null;
  isSigningIn: boolean;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  selectSandboxPersona: (personaKey: keyof typeof SANDBOX_PERSONAS) => void;
  updateActiveRole: (role: UserRole, facilityId: string | null) => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Auth readiness provider managing Firebase Google Sign-In (`onAuthStateChanged`),
 * Firestore RBAC profile loading, and simulated sandbox personas for local preview.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [liveUser, setLiveUser] = useState<UserProfile | null>(null);
  const [sandboxUser, setSandboxUser] = useState<UserProfile>(SANDBOX_PERSONAS.supply_manager);
  const [authReady, setAuthReady] = useState(false);
  const [firestoreOnline, setFirestoreOnline] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  useEffect(() => {
    let active = true;
    void testFirestoreConnection().then((online) => {
      if (active) {
        setFirestoreOnline(online);
      }
    });

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!firebaseUser) {
        setLiveUser(null);
        setAuthReady(true);
        return;
      }
      void ensureUserProfile(
        firebaseUser.uid,
        firebaseUser.displayName ?? 'Clinical User',
        firebaseUser.email ?? '',
      )
        .then((profile) => {
          if (active) {
            setLiveUser(profile);
            setAuthError(null);
            setAuthReady(true);
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setLiveUser({
              uid: firebaseUser.uid,
              displayName: firebaseUser.displayName ?? 'Clinical User',
              email: firebaseUser.email ?? '',
              role: 'pharmacist',
              facilityId: 'fac-a',
              isLiveAuth: true,
            });
            setAuthError(getSafeUserErrorMessage(error));
            setAuthReady(true);
          }
        });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Sign-in popup was blocked by your browser. Please allow popups and try again.');
      } else {
        setAuthError(getSafeUserErrorMessage(error));
      }
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
      setLiveUser(null);
    } catch (error: unknown) {
      setAuthError(getSafeUserErrorMessage(error));
    }
  }, []);

  const selectSandboxPersona = useCallback((personaKey: keyof typeof SANDBOX_PERSONAS) => {
    const selected = SANDBOX_PERSONAS[personaKey];
    if (selected) {
      setSandboxUser(selected);
      setAuthError(null);
    }
  }, []);

  const updateActiveRole = useCallback(
    async (role: UserRole, facilityId: string | null) => {
      setAuthError(null);
      if (liveUser) {
        try {
          await updateUserRoleOrFacility(liveUser.uid, {
            role,
            facilityId: facilityId ?? 'all',
          });
          setLiveUser((prev) => (prev ? { ...prev, role, facilityId } : prev));
        } catch (error: unknown) {
          setAuthError(getSafeUserErrorMessage(error));
          throw error;
        }
        return;
      }
      setSandboxUser((prev) => ({
        ...prev,
        role,
        facilityId: role === 'pharmacist' ? (facilityId ?? 'fac-a') : null,
      }));
    },
    [liveUser],
  );

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: liveUser ?? sandboxUser,
      authReady,
      firestoreOnline,
      authError,
      isSigningIn,
      signInWithGoogle,
      signOutUser,
      selectSandboxPersona,
      updateActiveRole,
      clearAuthError,
    }),
    [
      liveUser,
      sandboxUser,
      authReady,
      firestoreOnline,
      authError,
      isSigningIn,
      signInWithGoogle,
      signOutUser,
      selectSandboxPersona,
      updateActiveRole,
      clearAuthError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Consume the active authentication and RBAC role context.
 */
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
