import { useState } from 'react';
import { LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { ErrorState } from '../components/common/StateViews';
import { SANDBOX_PERSONAS, useAuth } from '../hooks/useAuth';
import type { UserRole } from '../types';
import { BOOTSTRAPPED_ADMIN_EMAIL, LOGIN_HERO_IMAGE_PATH } from '../utils/constants';
import { getRoleLabel, ROLE_CAPABILITY_MATRIX } from '../utils/rbac';

/**
 * Role-based Access & Sign-In screen offering real Firebase Google Authentication
 * (for live Firestore persistence and RBAC enforcement) plus simulated persona switching
 * so reviewers can test Admin, Supply Manager, and Facility Pharmacist views cleanly.
 */
export default function LoginPage() {
  const {
    user,
    authError,
    isSigningIn,
    signInWithGoogle,
    signOutUser,
    selectSandboxPersona,
    updateActiveRole,
    clearAuthError,
  } = useAuth();
  const [imageFailed, setImageFailed] = useState(false);
  const [roleUpdating, setRoleUpdating] = useState(false);

  const isBootstrapAdmin =
    Boolean(user?.isLiveAuth) &&
    user?.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const handleAdminRoleSwitch = async (role: UserRole, facilityId: string | null) => {
    setRoleUpdating(true);
    try {
      await updateActiveRole(role, facilityId);
    } finally {
      setRoleUpdating(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
          Access &amp; Role-Based Governance
        </h1>
        <p className="mt-1 text-sm text-[#526071]">
          Sign in with Google via Firebase Authentication to sync approvals, AI response caches, and
          immutable audit logs to Firestore, or switch simulated preview personas below.
        </p>
      </div>

      {authError ? (
        <ErrorState
          title="Authentication message"
          message={authError}
          onRetry={clearAuthError}
        />
      ) : null}

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <section
          aria-label="Account authentication"
          className="flex flex-col justify-between rounded-lg border border-[#E2E6EC] bg-white p-6 lg:col-span-7"
        >
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[#E2E6EC] pb-4">
              <div>
                <p className="text-xs font-medium text-[#0F5C5C]">
                  {user?.isLiveAuth ? 'Firebase Authenticated Session' : 'Local Simulated Preview'}
                </p>
                <h2 className="mt-1 text-lg font-semibold text-[#0F172A]">
                  {user?.displayName ?? 'Not signed in'}
                </h2>
                <p className="mt-0.5 text-xs text-[#526071]">
                  {user ? `${getRoleLabel(user.role)}` : 'No role active'}
                  {user?.facilityId ? ` · Assigned to ${user.facilityId.toUpperCase()}` : ''}
                  {user?.isLiveAuth && user.email ? ` · ${user.email}` : ''}
                </p>
              </div>
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#0F5C5C]" aria-hidden="true" />
            </div>

            {!user?.isLiveAuth ? (
              <div className="space-y-3">
                <p className="text-sm leading-relaxed text-[#334155]">
                  Authenticate with Google to persist human-in-the-loop transfer approvals,
                  procurement sign-offs, and Gemini cache entries in Cloud Firestore with verified
                  email security rules.
                </p>
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  disabled={isSigningIn}
                  className="inline-flex min-h-10 items-center gap-2 rounded-md bg-[#0F5C5C] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0B4747] disabled:opacity-50 whitespace-nowrap"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>{isSigningIn ? 'Opening Google Sign-In...' : 'Sign in with Google'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-[#334155]">
                  Connected to Firestore. Every approval or rejection creates an atomic paired
                  document inside <code className="font-mono text-xs">/auditLogs</code>.
                </p>

                {isBootstrapAdmin ? (
                  <div className="border-t border-[#E2E6EC] pt-4">
                    <p className="text-xs font-semibold text-[#0F172A]">
                      Admin Role Preview (updates /users/{user.uid})
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(
                        [
                          { role: 'admin', fac: null, label: 'System Admin' },
                          { role: 'supply_manager', fac: null, label: 'Supply Manager' },
                          { role: 'pharmacist', fac: 'fac-a', label: 'Pharmacist · Facility A' },
                          { role: 'pharmacist', fac: 'fac-b', label: 'Pharmacist · Facility B' },
                        ] as const
                      ).map((opt) => {
                        const active =
                          user.role === opt.role && (user.facilityId ?? null) === opt.fac;
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            disabled={roleUpdating}
                            onClick={() => void handleAdminRoleSwitch(opt.role, opt.fac)}
                            className={`min-h-9 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              active
                                ? 'border-[#0F5C5C] bg-[#EAF3F3] text-[#0F5C5C]'
                                : 'border-[#CBD3DE] bg-white text-[#334155] hover:bg-[#F1F4F8]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[#CBD3DE] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F1F4F8] whitespace-nowrap"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            )}

            {!user?.isLiveAuth ? (
              <div className="border-t border-[#E2E6EC] pt-5">
                <h3 className="text-xs font-semibold text-[#0F172A]">
                  Simulated Demo Personas (Local Preview Only)
                </h3>
                <p className="mt-1 text-xs text-[#526071]">
                  Switch personas to inspect how the interface enforces role-gated approval controls
                  before signing in.
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {Object.entries(SANDBOX_PERSONAS).map(([key, persona]) => {
                    const isActive = user?.uid === persona.uid;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          selectSandboxPersona(key as keyof typeof SANDBOX_PERSONAS)
                        }
                        aria-pressed={isActive}
                        className={`rounded-md border px-3 py-2.5 text-left transition-colors ${
                          isActive
                            ? 'border-[#0F5C5C] bg-[#EAF3F3]'
                            : 'border-[#E2E6EC] bg-white hover:bg-[#F7F8FA]'
                        }`}
                      >
                        <span className="block text-xs font-semibold text-[#0F172A]">
                          {persona.displayName}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-[#526071]">
                          {getRoleLabel(persona.role)}
                          {persona.facilityId ? ` · ${persona.facilityId.toUpperCase()}` : ' · All facilities'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        <div className="overflow-hidden rounded-lg border border-[#E2E6EC] bg-white lg:col-span-5">
          {!imageFailed ? (
            <img
              src={LOGIN_HERO_IMAGE_PATH}
              alt="Minimalist automated hospital pharmacy shelving stocked with organized clinical medicine cartons"
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="h-64 w-full object-cover lg:h-full"
            />
          ) : (
            <div className="flex h-64 flex-col items-center justify-center bg-[#EAF3F3] p-8 text-center lg:h-full">
              <ShieldCheck className="h-10 w-10 text-[#0F5C5C]" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-[#0F172A]">
                Human-in-the-Loop Supply Governance
              </p>
              <p className="mt-1 max-w-xs text-xs text-[#526071]">
                Simulated healthcare supply network connecting Facilities A, B, and C.
              </p>
            </div>
          )}
        </div>
      </div>

      <section aria-label="Role permission matrix" className="space-y-2.5">
        <h2 className="text-base font-semibold text-[#0F172A]">Role Permission Matrix</h2>
        <p className="text-xs text-[#526071]">
          Enforced identically in UI controls and server-side{' '}
          <code className="font-mono">firestore.rules</code>. New non-admin Google sign-ins default
          to Facility Pharmacist to prevent self-assigned escalation.
        </p>
        <div className="overflow-hidden rounded-lg border border-[#E2E6EC] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <caption className="sr-only">
                RBAC capability matrix comparing System Admin, Supply Manager, and Facility
                Pharmacist roles
              </caption>
              <thead className="border-b border-[#E2E6EC] bg-[#F7F8FA] font-semibold text-[#334155]">
                <tr>
                  <th scope="col" className="px-4 py-2.5">
                    Capability
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    System Admin
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Supply Manager
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Facility Pharmacist
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC] text-[#334155]">
                {ROLE_CAPABILITY_MATRIX.map((row) => (
                  <tr key={row.capability} className="hover:bg-[#F7F8FA]">
                    <td className="px-4 py-2.5 font-medium text-[#0F172A]">{row.capability}</td>
                    <td className="px-4 py-2.5">{row.admin}</td>
                    <td className="px-4 py-2.5">{row.supplyManager}</td>
                    <td className="px-4 py-2.5">{row.pharmacist}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
