import { useId, useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { TableSkeleton } from '../components/common/Skeleton';
import { ErrorState } from '../components/common/StateViews';
import { ProcurementTable } from '../components/procurement/ProcurementTable';
import { useAuth } from '../hooks/useAuth';
import { useInventoryData } from '../hooks/useInventoryData';
import type { ProcurementRecommendation } from '../types';
import { formatUsd, roundTo } from '../utils/sanitize';

interface PoDialogState {
  po: ProcurementRecommendation;
  action: 'approved' | 'rejected';
}

/**
 * Intelligent Procurement Planning page computing reorder quantities, reorder-by dates,
 * and estimated spend from forecasted consumption, supplier lead times, and incoming transfers.
 */
export default function ProcurementPage() {
  const { user } = useAuth();
  const {
    dataset,
    intelligence,
    isLoading,
    isSubmitting,
    error,
    submitProcurementDecision,
    reloadFromFirestore,
  } = useInventoryData();
  const facFilterId = useId();

  const [onlyNeeded, setOnlyNeeded] = useState(true);
  const [facilityFilter, setFacilityFilter] = useState('all');
  const [dialog, setDialog] = useState<PoDialogState | null>(null);

  const visible = useMemo(() => {
    return intelligence.procurementRecommendations.filter((po) => {
      if (onlyNeeded && po.reorderQuantity <= 0) return false;
      if (facilityFilter !== 'all' && po.facilityId !== facilityFilter) return false;
      return true;
    });
  }, [intelligence.procurementRecommendations, onlyNeeded, facilityFilter]);

  const metrics = useMemo(() => {
    const all = intelligence.procurementRecommendations.filter((p) => p.reorderQuantity > 0);
    const approved = all.filter((p) => p.status === 'approved');
    const pending = all.filter((p) => p.status === 'pending');
    const incomingDeducted = intelligence.procurementRecommendations.reduce(
      (sum, p) => sum + p.incomingTransferUnits,
      0,
    );
    return {
      pendingCount: pending.length,
      pendingSpend: roundTo(
        pending.reduce((sum, p) => sum + p.estimatedCostUsd, 0),
        0,
      ),
      approvedCount: approved.length,
      incomingDeducted: roundTo(incomingDeducted, 0),
    };
  }, [intelligence.procurementRecommendations]);

  const handleConfirm = async (note: string) => {
    if (!dialog) return;
    await submitProcurementDecision(dialog.po, dialog.action, note);
    setDialog(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
          Intelligent Procurement Planning
        </h1>
        <p className="mt-1 text-sm text-[#526071]">
          Purchase recommendations calculated from 30-day forecasted demand, supplier lead times,
          safety stock buffers, and approved incoming redistribution transfers.
        </p>
      </div>

      <section
        aria-label="Procurement summary"
        className="grid grid-cols-1 divide-y divide-[#E2E6EC] rounded-lg border border-[#E2E6EC] bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-[#526071]">Pending Purchase Orders</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#0F172A]">
            {metrics.pendingCount}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-[#526071]">
            Est. {formatUsd(metrics.pendingSpend)} total
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#526071]">Approved Orders</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#15803D]">
            {metrics.approvedCount}
          </p>
          <p className="mt-1 text-xs text-[#526071]">Recorded with human sign-off</p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#526071]">Incoming Transfers Offset</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#0F5C5C]">
            {metrics.incomingDeducted}
            <span className="ml-1.5 font-sans text-xs font-medium text-[#526071]">units</span>
          </p>
          <p className="mt-1 text-xs text-[#526071]">Approve transfers to lower PO spend</p>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter procurement recommendations"
          className="flex items-center gap-1 rounded-md bg-[#E9EEF3] p-1"
        >
          <button
            type="button"
            onClick={() => setOnlyNeeded(true)}
            aria-pressed={onlyNeeded}
            className={`min-h-8 rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              onlyNeeded ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            Orders needed
          </button>
          <button
            type="button"
            onClick={() => setOnlyNeeded(false)}
            aria-pressed={!onlyNeeded}
            className={`min-h-8 rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              !onlyNeeded
                ? 'bg-white text-[#0F172A] shadow-xs'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            All pairs ({intelligence.procurementRecommendations.length})
          </button>
        </div>

        <div>
          <label htmlFor={facFilterId} className="sr-only">
            Filter procurement orders by facility
          </label>
          <select
            id={facFilterId}
            value={facilityFilter}
            onChange={(e) => setFacilityFilter(e.target.value)}
            className="min-h-9 rounded-md border border-[#CBD3DE] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#0F5C5C]"
          >
            <option value="all">All facilities</option>
            {dataset.facilities.map((f) => (
              <option key={f.id} value={f.id}>
                {f.shortName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <TableSkeleton rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void reloadFromFirestore()} />
      ) : (
        <ProcurementTable
          recommendations={visible}
          user={user}
          onApprove={(po) => setDialog({ po, action: 'approved' })}
          onReject={(po) => setDialog({ po, action: 'rejected' })}
          onResetFilters={() => {
            setOnlyNeeded(false);
            setFacilityFilter('all');
          }}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(dialog)}
        title={
          dialog?.action === 'approved'
            ? `Approve PO of ${dialog.po.reorderQuantity} ${dialog.po.unit}?`
            : `Reject PO for ${dialog?.po.medicineAlias ?? ''}?`
        }
        description={
          dialog
            ? dialog.action === 'approved'
              ? `Records human approval for purchasing ${dialog.po.reorderQuantity} ${dialog.po.unit} of ${dialog.po.medicineName} for ${dialog.po.facilityName} (est. ${formatUsd(dialog.po.estimatedCostUsd)}, ${dialog.po.leadTimeDays}d supplier lead time).`
              : `Marks the suggested purchase order for ${dialog.po.medicineName} at ${dialog.po.facilityName} as rejected and records the justification in the immutable audit log.`
            : ''
        }
        confirmLabel={dialog?.action === 'approved' ? 'Confirm PO approval' : 'Confirm rejection'}
        variant={dialog?.action === 'approved' ? 'approve' : 'reject'}
        requireNote={dialog?.action === 'rejected'}
        isSubmitting={isSubmitting}
        onConfirm={handleConfirm}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}
