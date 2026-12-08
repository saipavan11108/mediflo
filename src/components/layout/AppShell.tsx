import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight,
  ClipboardList,
  Clock,
  LayoutGrid,
  LogIn,
  Menu,
  ShieldCheck,
  ShoppingBag,
  X,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useInventoryData } from '../../hooks/useInventoryData';
import { getRoleLabel } from '../../utils/rbac';
import { SimulatedBanner } from '../common/SimulatedBanner';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutGrid;
  countKey?: 'alerts' | 'expiry' | 'transfers' | 'procurement' | 'audit';
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutGrid, countKey: 'alerts' },
  { to: '/expiry', label: 'Expiry Risk', icon: Clock, countKey: 'expiry' },
  { to: '/redistribution', label: 'Redistribution', icon: ArrowLeftRight, countKey: 'transfers' },
  { to: '/procurement', label: 'Procurement', icon: ShoppingBag, countKey: 'procurement' },
  { to: '/audit', label: 'Audit Log', icon: ClipboardList, countKey: 'audit' },
  { to: '/login', label: 'Access & Roles', icon: ShieldCheck },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/expiry': 'Expiry Intelligence',
  '/redistribution': 'Smart Redistribution',
  '/procurement': 'Procurement Planning',
  '/audit': 'Audit Log',
  '/login': 'Access & Roles',
};

/**
 * Primary MediFlow workspace shell inspired by a clean shelf/catalog workspace layout:
 * collapsible 248px left rail, crisp 3-zone top bar, skip link, inline simulated-data notice,
 * and generous white/cool-slate content canvas responsive down to 320px.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { user, firestoreOnline } = useAuth();
  const { intelligence, auditLogs, statusBanner, error, clearMessages } = useInventoryData();
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileNavOpen) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileNavOpen]);

  const counts = {
    alerts: intelligence.kpis.criticalStockouts + intelligence.kpis.highStockouts,
    expiry: intelligence.expiryRisks.filter((e) => e.unitsAtRisk > 0).length,
    transfers: intelligence.kpis.pendingTransfers,
    procurement: intelligence.kpis.pendingProcurements,
    audit: auditLogs.length,
  };

  const currentTitle = ROUTE_TITLES[location.pathname] ?? 'Overview';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-14 items-center justify-between border-b border-[#E2E6EC] px-5">
        <Link
          to="/"
          className="font-display text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
        >
          MediFlow
        </Link>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation menu"
          className="rounded-md p-1.5 text-[#526071] hover:bg-[#F1F4F8] lg:hidden"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4">
        <p className="px-2.5 pb-2 text-xs font-medium text-[#526071]">Supply Intelligence</p>
        <ul className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const count = item.countKey ? counts[item.countKey] : undefined;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    `flex min-h-10 items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#EAF3F3] font-semibold text-[#0F5C5C]'
                        : 'font-medium text-[#334155] hover:bg-[#F1F4F8] hover:text-[#0F172A]'
                    }`
                  }
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {count !== undefined && count > 0 ? (
                    <span className="font-mono text-xs tabular-nums text-[#526071]">{count}</span>
                  ) : null}
                </NavLink>
              </li>
            );
          })}
        </ul>

        <div className="mt-6 border-t border-[#E2E6EC] px-2.5 pt-4">
          <p className="text-xs font-medium text-[#526071]">Monitored Network</p>
          <ul className="mt-2 space-y-1.5 text-xs text-[#334155]">
            <li className="flex items-center justify-between">
              <span className="truncate">Facility A · Northgate</span>
              <span className="font-mono text-[11px] tabular-nums text-[#526071]">320 beds</span>
            </li>
            <li className="flex items-center justify-between">
              <span className="truncate">Facility B · Mercy</span>
              <span className="font-mono text-[11px] tabular-nums text-[#526071]">240 beds</span>
            </li>
            <li className="flex items-center justify-between">
              <span className="truncate">Facility C · Harborview</span>
              <span className="font-mono text-[11px] tabular-nums text-[#526071]">95 beds</span>
            </li>
          </ul>
        </div>
      </nav>

      <div className="border-t border-[#E2E6EC] p-4">
        <Link
          to="/login"
          className="block rounded-md p-2 transition-colors hover:bg-[#F1F4F8]"
          aria-label="Manage active role and account sign-in"
        >
          <p className="truncate text-sm font-semibold text-[#0F172A]">
            {user?.displayName ?? 'Guest Reviewer'}
          </p>
          <p className="mt-0.5 truncate text-xs text-[#526071]">
            {user ? getRoleLabel(user.role) : 'Not signed in'}
            {user?.facilityId ? ` · ${user.facilityId.toUpperCase()}` : ''}
          </p>
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0F172A] lg:flex">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop left shelf rail */}
      <aside className="hidden w-62 shrink-0 border-r border-[#E2E6EC] bg-white lg:fixed lg:inset-y-0 lg:left-0 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over navigation */}
      {mobileNavOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setMobileNavOpen(false);
            }
          }}
        >
          <div className="w-68 max-w-[85vw] border-r border-[#E2E6EC] bg-white shadow-sm">
            {sidebarContent}
          </div>
          <div className="flex-1 bg-[#0F172A]/35" aria-hidden="true" />
        </div>
      ) : null}

      <div className="flex min-h-screen min-w-0 flex-1 flex-col lg:pl-62">
        {/* Strict 3-zone top bar (<= 56px tall to respect <=15% mobile sticky cap) */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#E2E6EC] bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-md text-[#334155] hover:bg-[#F1F4F8] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-[#526071] sm:inline whitespace-nowrap">MediFlow</span>
              <span aria-hidden="true" className="hidden text-[#CBD3DE] sm:inline">
                /
              </span>
              <span className="truncate font-semibold text-[#0F172A] whitespace-nowrap">
                {currentTitle}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/login"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-[#0F5C5C] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#0B4747] whitespace-nowrap shrink-0"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{user?.isLiveAuth ? getRoleLabel(user.role) : 'Sign in / Switch Role'}</span>
            </Link>
          </div>
        </header>

        <SimulatedBanner isLiveAuth={Boolean(user?.isLiveAuth)} />

        {!firestoreOnline && user?.isLiveAuth ? (
          <div
            role="alert"
            className="border-b border-[#FDE68A] bg-[#FFFBEB] px-4 py-2 text-xs text-[#92400E] sm:px-6 lg:px-8"
          >
            Firestore appears offline. Check your Firebase connection; local deterministic metrics
            remain visible.
          </div>
        ) : null}

        {statusBanner ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-4 border-b border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-xs text-[#166534] sm:px-6 lg:px-8"
          >
            <span>{statusBanner}</span>
            <button
              type="button"
              onClick={clearMessages}
              aria-label="Dismiss notification"
              className="font-medium underline hover:text-[#14532D] whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 border-b border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#991B1B] sm:px-6 lg:px-8"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={clearMessages}
              aria-label="Dismiss error"
              className="font-medium underline hover:text-[#7F1D1D] whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8"
        >
          {children}
        </main>

        <footer className="border-t border-[#E2E6EC] bg-white px-4 py-4 text-xs text-[#526071] sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2">
            <p>
              MediFlow · Simulated data only · Decision support platform requiring authorized human
              approval.
            </p>
            <p>No real patient records are stored or processed.</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
