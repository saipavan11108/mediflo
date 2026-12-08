import { Check, Lock, X } from 'lucide-react';
import type { ProcurementRecommendation, UserProfile } from '../../types';
import { formatShortDate } from '../../utils/date';
import { canApproveProcurement } from '../../utils/rbac';
import { formatUsd } from '../../utils/sanitize';
import { ApprovalStatusLabel, RiskIndicator } from '../common/RiskIndicator';
import { EmptyState } from '../common/StateViews';

interface ProcurementTableProps {
  recommendations: readonly ProcurementRecommendation[];
  user: UserProfile | null;
  onApprove: (po: ProcurementRecommendation) => void;
  onReject: (po: ProcurementRecommendation) => void;
  onResetFilters: () => void;
}

/**
 * Accessible procurement planning table accounting for supplier lead times,
 * safety buffers, and approved incoming cross-facility transfers.
 */
export function ProcurementTable({
  recommendations,
  user,
  onApprove,
  onReject,
  onResetFilters,
}: ProcurementTableProps) {
  if (recommendations.length === 0) {
    return (
      <EmptyState
        title="No procurement recommendations match these filters"
        description="Toggle to include healthy items or reset the facility filter to review all reorder points."
        actionLabel="Reset filters"
        onAction={onResetFilters}
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-[#E2E6EC] bg-white">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[880px] border-collapse text-left text-sm">
          <caption className="sr-only">
            Intelligent procurement purchase order recommendations accounting for lead time and
            incoming transfers
          </caption>
          <thead className="border-b border-[#E2E6EC] bg-[#F7F8FA] text-xs font-semibold text-[#334155]">
            <tr>
              <th scope="col" className="px-4 py-2.5">
                Medicine &amp; Facility
              </th>
              <th scope="col" className="px-4 py-2.5">
                Urgency
              </th>
              <th scope="col" className="px-4 py-2.5 text-right">
                Stock + Incoming
              </th>
              <th scope="col" className="px-4 py-2.5 text-right">
                ROP / Lead Time
              </th>
              <th scope="col" className="px-4 py-2.5 text-right">
                Reorder Qty
              </th>
              <th scope="col" className="px-4 py-2.5 text-right">
                Order By
              </th>
              <th scope="col" className="px-4 py-2.5 text-right">
                Est. Spend
              </th>
              <th scope="col" className="px-4 py-2.5">
                Status
              </th>
              <th scope="col" className="px-4 py-2.5 text-right">
                Decision
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E6EC]">
            {recommendations.map((po) => {
              const needsOrder = po.reorderQuantity > 0;
              const authorized = canApproveProcurement(user, po.facilityId);
              const locked = po.status !== 'pending' && user?.role !== 'admin';
              return (
                <tr key={po.id} className="hover:bg-[#F7F8FA]">
                  <td className="px-4 py-2.5">
                    <span className="block font-medium text-[#0F172A]">{po.medicineName}</span>
                    <span className="block text-xs text-[#526071]">
                      {po.medicineAlias} · {po.facilityName}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <RiskIndicator level={po.urgency} compact />
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                    <span className="text-[#0F172A]">{po.currentStock}</span>
                    {po.incomingTransferUnits > 0 ? (
                      <span className="ml-1 font-semibold text-[#0F5C5C]">
                        +{po.incomingTransferUnits}
                      </span>
                    ) : null}
                    <span className="ml-1 text-[#526071]">{po.unit}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-[#334155]">
                    <span className="block">{po.reorderPointUnits} {po.unit}</span>
                    <span className="block text-[11px] text-[#526071]">
                      {po.leadTimeDays}d lead · {po.safetyStockDays}d safety
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-[#0F172A]">
                    {needsOrder ? `${po.reorderQuantity} ${po.unit}` : 'No order needed'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-[#334155]">
                    {formatShortDate(po.reorderByDate)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-[#0F172A]">
                    {needsOrder ? formatUsd(po.estimatedCostUsd) : '—'}
                  </td>
                  <td className="px-4 py-2.5">
                    {needsOrder ? (
                      <ApprovalStatusLabel status={po.status} />
                    ) : (
                      <span className="text-xs text-[#526071]">Sufficient</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {!needsOrder ? (
                      <span className="text-xs text-[#526071]">—</span>
                    ) : !authorized ? (
                      <span
                        title="Only Admins, Supply Managers, or this facility's Pharmacist may approve"
                        className="inline-flex items-center gap-1 text-xs text-[#526071] whitespace-nowrap"
                      >
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        Restricted
                      </span>
                    ) : locked ? (
                      <span className="text-xs text-[#526071]">Locked</span>
                    ) : (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onReject(po)}
                          aria-label={`Reject purchase order for ${po.medicineAlias} at ${po.facilityName}`}
                          className="inline-flex min-h-8 items-center rounded border border-[#FCA5A5] bg-white px-2 py-1 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onApprove(po)}
                          aria-label={`Approve purchase order for ${po.medicineAlias} at ${po.facilityName}`}
                          className="inline-flex min-h-8 items-center gap-1 rounded bg-[#0F5C5C] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#0B4747] whitespace-nowrap"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Approve PO</span>
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
