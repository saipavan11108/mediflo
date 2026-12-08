import type { AuditLogEntry } from '../../types';
import { formatTimestamp } from '../../utils/date';
import { getRoleLabel } from '../../utils/rbac';
import { ApprovalStatusLabel } from '../common/RiskIndicator';
import { EmptyState } from '../common/StateViews';

interface AuditLogTableProps {
  entries: readonly AuditLogEntry[];
}

/**
 * Read-only immutable audit log table capturing every transfer and procurement
 * approval or rejection decision with actor identity, role, timestamp, and note.
 */
export function AuditLogTable({ entries }: AuditLogTableProps) {
  if (entries.length === 0) {
    return (
      <EmptyState
        title="No approval decisions recorded yet"
        description="Approve or reject a transfer proposal or procurement order to create an immutable audit log entry."
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-[#E2E6EC] bg-white">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
          <caption className="sr-only">
            Immutable audit trail of transfer and procurement decisions
          </caption>
          <thead className="border-b border-[#E2E6EC] bg-[#F7F8FA] text-xs font-semibold text-[#334155]">
            <tr>
              <th scope="col" className="px-4 py-2.5">
                Timestamp (UTC)
              </th>
              <th scope="col" className="px-4 py-2.5">
                Action
              </th>
              <th scope="col" className="px-4 py-2.5">
                Type
              </th>
              <th scope="col" className="px-4 py-2.5">
                Summary &amp; Reviewer Note
              </th>
              <th scope="col" className="px-4 py-2.5">
                Actor &amp; Role
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E6EC]">
            {entries.map((entry) => (
              <tr key={entry.id} className="hover:bg-[#F7F8FA]">
                <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-[#334155] whitespace-nowrap">
                  {formatTimestamp(entry.timestampIso)}
                </td>
                <td className="px-4 py-2.5">
                  <ApprovalStatusLabel status={entry.action} />
                </td>
                <td className="px-4 py-2.5 text-xs capitalize text-[#334155]">
                  {entry.entityType}
                </td>
                <td className="px-4 py-2.5 text-xs text-[#0F172A]">
                  <p className="font-medium">{entry.summary}</p>
                  {entry.note ? (
                    <p className="mt-0.5 text-[#526071]">Note: {entry.note}</p>
                  ) : null}
                </td>
                <td className="px-4 py-2.5 text-xs">
                  <span className="block font-medium text-[#0F172A]">{entry.actorName}</span>
                  <span className="block text-[#526071]">{getRoleLabel(entry.actorRole)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
