import { useId, useMemo, useState } from 'react';
import { AIExplanationDrawer } from '../components/ai/AIExplanationDrawer';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { TableSkeleton } from '../components/common/Skeleton';
import { EmptyState, ErrorState } from '../components/common/StateViews';
import { ProposalCard } from '../components/redistribution/ProposalCard';
import { useAIExplanationDrawer } from '../hooks/useAIExplanation';
import { useAuth } from '../hooks/useAuth';
import { useInventoryData } from '../hooks/useInventoryData';
import type { ApprovalStatus, TransferProposal } from '../types';
import { canApproveTransfer, getRoleLabel } from '../utils/rbac';
import { formatUsd } from '../utils/sanitize';

interface DialogState {
  proposal: TransferProposal;
  action: 'approved' | 'rejected';
}

/**
 * Smart Cross-Facility Redistribution page displaying ranked transfer proposals,
 * role-gated human approval confirmation dialogs, AI explanation drawer, and transport matrix.
 */
export default function RedistributionPage() {
  const { user } = useAuth();
  const {
    dataset,
    intelligence,
    isLoading,
    isSubmitting,
    error,
    submitTransferDecision,
    reloadFromFirestore,
  } = useInventoryData();
  const drawer = useAIExplanationDrawer();
  const facFilterId = useId();

  const [statusFilter, setStatusFilter] = useState<'all' | ApprovalStatus>('all');
  const [facilityFilter, setFacilityFilter] = useState('all');
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const visibleProposals = useMemo(() => {
    return intelligence.transferProposals.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (
        facilityFilter !== 'all' &&
        p.fromFacilityId !== facilityFilter &&
        p.toFacilityId !== facilityFilter
      ) {
        return false;
      }
      return true;
    });
  }, [intelligence.transferProposals, statusFilter, facilityFilter]);

  const facilityMap = useMemo(
    () => new Map(dataset.facilities.map((f) => [f.id, f])),
    [dataset.facilities],
  );

  const handleConfirm = async (note: string) => {
    if (!dialog) return;
    await submitTransferDecision(dialog.proposal, dialog.action, note);
    setDialog(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
            Smart Redistribution Proposals
          </h1>
          <p className="mt-1 text-sm text-[#526071]">
            Deterministic FEFO donor-to-recipient matching protecting donor safety buffers,
            excluding expired-on-arrival lots, and respecting route transit times.
          </p>
        </div>
        <p className="text-xs text-[#526071]">
          Active role:{' '}
          <span className="font-semibold text-[#0F172A]">
            {user ? getRoleLabel(user.role) : 'Guest'}
          </span>{' '}
          · {canApproveTransfer(user) ? 'Authorized to approve' : 'Read-only for transfers'}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter proposals by approval status"
          className="flex flex-wrap items-center gap-1 rounded-md bg-[#E9EEF3] p-1"
        >
          {(['all', 'pending', 'approved', 'rejected'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              aria-pressed={statusFilter === status}
              className={`min-h-8 rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === status
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#334155] hover:text-[#0F172A]'
              }`}
            >
              {status === 'all' ? 'All statuses' : status}
            </button>
          ))}
        </div>

        <div>
          <label htmlFor={facFilterId} className="sr-only">
            Filter proposals involving a facility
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
        <TableSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void reloadFromFirestore()} />
      ) : visibleProposals.length === 0 ? (
        <EmptyState
          title="No transfer proposals in this view"
          description="Either no proposals match the current filter, or all candidate surpluses have been reviewed."
          actionLabel="Show all proposals"
          onAction={() => {
            setStatusFilter('all');
            setFacilityFilter('all');
          }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {visibleProposals.map((proposal) => (
            <ProposalCard
              key={proposal.id}
              proposal={proposal}
              user={user}
              onExplain={(p) => void drawer.openTransferExplanation(p)}
              onApprove={(p) => setDialog({ proposal: p, action: 'approved' })}
              onReject={(p) => setDialog({ proposal: p, action: 'rejected' })}
            />
          ))}
        </div>
      )}

      <section aria-label="Simulated inter-facility transport matrix" className="space-y-2.5 pt-2">
        <h2 className="text-base font-semibold text-[#0F172A]">Inter-Facility Transport Matrix</h2>
        <div className="overflow-hidden rounded-lg border border-[#E2E6EC] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <caption className="sr-only">
                Distance, transit time, cost, and cold-chain support between facilities
              </caption>
              <thead className="border-b border-[#E2E6EC] bg-[#F7F8FA] font-semibold text-[#334155]">
                <tr>
                  <th scope="col" className="px-4 py-2">
                    Origin
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Destination
                  </th>
                  <th scope="col" className="px-4 py-2 text-right">
                    Distance
                  </th>
                  <th scope="col" className="px-4 py-2 text-right">
                    Transit Time
                  </th>
                  <th scope="col" className="px-4 py-2 text-right">
                    Est. Courier Cost
                  </th>
                  <th scope="col" className="px-4 py-2">
                    Cold Chain
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC] font-mono tabular-nums text-[#334155]">
                {dataset.transportMatrix.map((route) => {
                  const from = facilityMap.get(route.fromFacilityId);
                  const to = facilityMap.get(route.toFacilityId);
                  return (
                    <tr
                      key={`${route.fromFacilityId}_${route.toFacilityId}`}
                      className="hover:bg-[#F7F8FA]"
                    >
                      <td className="px-4 py-2 font-sans text-[#0F172A]">
                        {from?.shortName ?? route.fromFacilityId}
                      </td>
                      <td className="px-4 py-2 font-sans text-[#0F172A]">
                        {to?.shortName ?? route.toFacilityId}
                      </td>
                      <td className="px-4 py-2 text-right">{route.distanceKm} km</td>
                      <td className="px-4 py-2 text-right">{route.transitHours} h</td>
                      <td className="px-4 py-2 text-right">{formatUsd(route.estimatedCostUsd)}</td>
                      <td className="px-4 py-2 font-sans">
                        {route.coldChainSupported ? 'Supported (2–8 °C)' : 'Ambient only'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <ConfirmDialog
        isOpen={Boolean(dialog)}
        title={
          dialog?.action === 'approved'
            ? `Approve transfer of ${dialog.proposal.quantity} ${dialog.proposal.unit}?`
            : `Reject transfer proposal ${dialog?.proposal.medicineAlias ?? ''}?`
        }
        description={
          dialog
            ? dialog.action === 'approved'
              ? `This records your approval to move ${dialog.proposal.quantity} ${dialog.proposal.unit} of ${dialog.proposal.medicineName} from ${dialog.proposal.fromFacilityName} to ${dialog.proposal.toFacilityName}. Incoming units are immediately deducted from recipient procurement reorder quantities.`
              : `This marks the transfer of ${dialog.proposal.quantity} ${dialog.proposal.unit} of ${dialog.proposal.medicineName} as rejected and appends an immutable entry to the audit log.`
            : ''
        }
        confirmLabel={dialog?.action === 'approved' ? 'Confirm approval' : 'Confirm rejection'}
        variant={dialog?.action === 'approved' ? 'approve' : 'reject'}
        requireNote={dialog?.action === 'rejected'}
        isSubmitting={isSubmitting}
        onConfirm={handleConfirm}
        onClose={() => setDialog(null)}
      />

      <AIExplanationDrawer
        isOpen={drawer.isOpen}
        title={drawer.title}
        explanation={drawer.explanation}
        isLoading={drawer.isLoading}
        error={drawer.error}
        onClose={drawer.closeDrawer}
      />
    </div>
  );
}
