import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PageSkeleton } from './components/common/Skeleton';
import { AppShell } from './components/layout/AppShell';
import { ErrorBoundary } from './components/layout/ErrorBoundary';
import { AuthProvider } from './hooks/useAuth';
import { InventoryProvider } from './hooks/useInventoryData';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ExpiryPage = lazy(() => import('./pages/ExpiryPage'));
const RedistributionPage = lazy(() => import('./pages/RedistributionPage'));
const ProcurementPage = lazy(() => import('./pages/ProcurementPage'));
const AuditLogPage = lazy(() => import('./pages/AuditLogPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));

/**
 * Root MediFlow SPA wiring auth readiness, shared inventory intelligence,
 * route-level code splitting, and defensive error boundaries.
 */
export default function App() {
  return (
    <ErrorBoundary sectionName="MediFlow">
      <AuthProvider>
        <InventoryProvider>
          <BrowserRouter>
            <AppShell>
              <Suspense fallback={<PageSkeleton />}>
                <Routes>
                  <Route
                    path="/"
                    element={
                      <ErrorBoundary sectionName="Dashboard">
                        <DashboardPage />
                      </ErrorBoundary>
                    }
                  />
                  <Route
                    path="/expiry"
                    element={
                      <ErrorBoundary sectionName="Expiry Intelligence">
                        <ExpiryPage />
                      </ErrorBoundary>
                    }
                  />
                  <Route
                    path="/redistribution"
                    element={
                      <ErrorBoundary sectionName="Smart Redistribution">
                        <RedistributionPage />
                      </ErrorBoundary>
                    }
                  />
                  <Route
                    path="/procurement"
                    element={
                      <ErrorBoundary sectionName="Procurement Planning">
                        <ProcurementPage />
                      </ErrorBoundary>
                    }
                  />
                  <Route
                    path="/audit"
                    element={
                      <ErrorBoundary sectionName="Audit Log">
                        <AuditLogPage />
                      </ErrorBoundary>
                    }
                  />
                  <Route
                    path="/login"
                    element={
                      <ErrorBoundary sectionName="Access & Roles">
                        <LoginPage />
                      </ErrorBoundary>
                    }
                  />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </AppShell>
          </BrowserRouter>
        </InventoryProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
