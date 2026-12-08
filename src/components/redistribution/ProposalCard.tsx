import { ArrowRight, Check, Lock, MessageSquareText, X } from 'lucide-react';
import type { TransferProposal, UserProfile } from '../../types';
import { formatShortDate, formatTimestamp } from '../../utils/date';
import { canApproveTransfer, getRoleLabel } from '../../utils/rbac';
import { formatUsd } from '../../utils/sanitize';
import { ApprovalStatusLabel } from '../common/RiskIndicator';

interface ProposalCardProps {
  proposal: TransferProposal;
  user: UserProfile | null;
  onExplain: (proposal: TransferProposal) => void;
  onApprove: (proposal: TransferProposal) => void;
  onReject: (proposal: TransferProposal) => void;
}

/**
 * Clean shelf-style cross-facility transfer proposal card showing donor->recipient route,
 * FEFO batch allocations, donor safety-buffer verification, AI explain trigger,
 * and strictly role-gated Approve / Reject human-in-the-loop buttons.
 */
export function ProposalCard({
  proposal,
  user,
  onExplain,
  onApprove,
  onReject,
}: ProposalCardProps) {
  const authorized = canApproveTransfer(user);
  const canAct = authorized && (proposal.status === 'pending' || user?.role === 'admin');
  const isFinalForNonAdmin = proposal.status !== 'pending' && user?.role !== 'admin';

  return (
    <article
      aria-label={`Transfer proposal for ${proposal.medicineAlias} from ${proposal.fromFacilityName} to ${proposal.toFacilityName}`}
      className="flex flex-col justify-between rounded-lg border border-[#E2E6EC] bg-white p-5"
    >
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-[#526071]">
              <span className="font-mono font-semibold text-[#0F172A]">
                {proposal.medicineAlias}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {proposal.transitHours}h transit ({proposal.distanceKm} km)
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Est. {formatUsd(proposal.estimatedCostUsd)}
              </span>
            </p>
            <h3 className="mt-1 text-base font-semibold text-[#0F172A]">
              {proposal.medicineName}
            </h3>
          </div>
          <ApprovalStatusLabel status={proposal.status} />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-y border-[#E2E6EC] py-3 text-sm">
          <span className="font-medium text-[#0F172A]">{proposal.fromFacilityName}</span>
          <ArrowRight className="h-4 w-4 shrink-0 text-[#0F5C5C]" aria-hidden="true" />
          <span className="font-medium text-[#0F172A]">{proposal.toFacilityName}</span>
          <span className="ml-auto font-mono text-base font-semibold tabular-nums text-[#0F5C5C]">
            {proposal.quantity} {proposal.unit}
          </span>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-[#526071]">Recipient coverage</dt>
            <dd className="mt-0.5 font-mono font-semibold tabular-nums text-[#0F172A]">
              {proposal.recipientDaysBefore} d → {proposal.recipientDaysAfter} d
            </dd>
          </div>
          <div>
            <dt className="text-[#526071]">Donor post-transfer</dt>
            <dd className="mt-0.5 font-mono font-semibold tabular-nums text-[#0F172A]">
              {proposal.donorStockAfter} {proposal.unit}{' '}
              <span className="font-sans font-normal text-[#526071]">
                (buffer {proposal.donorSafetyBufferUnits})
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-[#526071]">Expiry wastage prevented</dt>
            <dd className="mt-0.5 font-mono font-semibold tabular-nums text-[#15803D]">
              {proposal.expiryUnitsSaved} {proposal.unit}
            </dd>
          </div>
        </dl>

        <div className="mt-4">
          <p className="text-xs font-medium text-[#526071]">FEFO Batch Allocation</p>
          <ul className="mt-1.5 space-y-1 font-mono text-xs tabular-nums text-[#334155]">
            {proposal.batches.map((b) => (
              <li key={b.batchId} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Lot {b.batchNumber} · {b.quantity} {proposal.unit}
                </span>
                <span className="text-[#526071]">
                  Exp {formatShortDate(b.expiryDate)} ({b.daysRemainingOnArrival}d usable on
                  arrival)
                </span>
              </li>
            ))}
          </ul>
        </div>

        {proposal.reviewedBy ? (
          <div className="mt-4 border-t border-[#E2E6EC] pt-3 text-xs text-[#526071]">
            <p>
              {proposal.status === 'approved' ? 'Approved' : 'Rejected'} by{' '}
              <span className="font-medium text-[#0F172A]">{proposal.reviewedBy}</span>
              {proposal.reviewedByRole ? ` (${getRoleLabel(proposal.reviewedByRole)})` : ''}
              {proposal.reviewedAt ? ` · ${formatTimestamp(proposal.reviewedAt)}` : ''}
            </p>
            {proposal.reviewNote ? (
              <p className="mt-1 text-[#334155]">Note: {proposal.reviewNote}</p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E6EC] pt-4">
        <button
          type="button"
          onClick={() => onExplain(proposal)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[#CBD3DE] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition-colors hover:border-[#0F5C5C] hover:text-[#0F5C5C] whitespace-nowrap"
        >
          <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Explain this proposal</span>
        </button>

        {!authorized ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-[#526071]">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Supply Manager or Admin required</span>
          </span>
        ) : isFinalForNonAdmin ? (
          <span className="text-xs text-[#526071]">Decision locked (Admin to revise)</span>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canAct}
              onClick={() => onReject(proposal)}
              className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[#FCA5A5] bg-white px-3 py-1.5 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-[#FEF2F2] disabled:opacity-45 whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{proposal.status === 'rejected' ? 'Rejected' : 'Reject'}</span>
            </button>
            <button
              type="button"
              disabled={!canAct}
              onClick={() => onApprove(proposal)}
              className="inline-flex min-h-9 items-center gap-1 rounded-md bg-[#0F5C5C] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#0B4747] disabled:opacity-45 whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{proposal.status === 'approved' ? 'Re-approve' : 'Approve transfer'}</span>
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
