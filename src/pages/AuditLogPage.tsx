import { useState } from 'react';
import { Database, RotateCcw } from 'lucide-react';
import { AuditLogTable } from '../components/audit/AuditLogTable';
import { TableSkeleton } from '../components/common/Skeleton';
import { ErrorState } from '../components/common/StateViews';
import { useAuth } from '../hooks/useAuth';
import { useInventoryData } from '../hooks/useInventoryData';
import { canSeedDatabase } from '../utils/rbac';

/**
 * Immutable Approval Audit Log page with entity-type filtering and one-time Admin Firestore seed action.
 */
export default function AuditLogPage() {
  const { user } = useAuth();
  const {
    auditLogs,
    isLoading,
    isSubmitting,
    isSeededInFirestore,
    error,
    triggerFirestoreSeed,
    resetLocalDemoDecisions,
    reloadFromFirestore,
  } = useInventoryData();
  const [filterType, setFilterType] = useState<'all' | 'transfer' | 'procurement'>('all');

  const filtered = auditLogs.filter((entry) =>
    filterType === 'all' ? true : entry.entityType === filterType,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">Approval Audit Log</h1>
          <p className="mt-1 text-sm text-[#526071]">
            Append-only record of every transfer and procurement approval or rejection. Firestore
            rules forbid modifying or deleting committed audit entries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canSeedDatabase(user) ? (
            <button
              type="button"
              disabled={isSubmitting || isSeededInFirestore}
              onClick={() => void triggerFirestoreSeed()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[#CBD3DE] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F1F4F8] disabled:opacity-50 whitespace-nowrap"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isSeededInFirestore ? 'Facilities seeded' : 'Seed facilities to Firestore'}
              </span>
            </button>
          ) : null}

          {!user?.isLiveAuth && auditLogs.length > 0 ? (
            <button
              type="button"
              onClick={resetLocalDemoDecisions}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[#CBD3DE] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F1F4F8] whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset local preview</span>
            </button>
          ) : null}
        </div>
      </div>

      <div
        role="group"
        aria-label="Filter audit log by record type"
        className="inline-flex items-center gap-1 rounded-md bg-[#E9EEF3] p-1"
      >
        {(['all', 'transfer', 'procurement'] as const).map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setFilterType(type)}
            aria-pressed={filterType === type}
            className={`min-h-8 rounded px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
              filterType === type
                ? 'bg-white text-[#0F172A] shadow-xs'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            {type === 'all' ? `All (${auditLogs.length})` : `${type}s`}
          </button>
        ))}
      </div>

      {isLoading ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void reloadFromFirestore()} />
      ) : (
        <AuditLogTable entries={filtered} />
      )}
    </div>
  );
}
