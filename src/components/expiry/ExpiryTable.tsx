import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { ExpiryAction, ExpiryRiskAssessment, Facility, Medicine } from '../../types';
import { DEFAULT_TABLE_PAGE_SIZE } from '../../utils/constants';
import { formatShortDate } from '../../utils/date';
import { formatUsd } from '../../utils/sanitize';
import { Pagination } from '../common/Pagination';
import { ExpiryActionLabel, RiskIndicator } from '../common/RiskIndicator';
import { EmptyState } from '../common/StateViews';

type ExpirySortField = 'daysUntilExpiry' | 'unitsAtRisk' | 'valueAtRiskUsd';

interface ExpiryTableProps {
  assessments: readonly ExpiryRiskAssessment[];
  facilities: readonly Facility[];
  medicines: readonly Medicine[];
  actionFilter: 'all' | ExpiryAction;
  facilityFilter: string;
  onResetFilters: () => void;
}

/**
 * Accessible FEFO expiry risk table showing days until expiry, units consumed before expiry,
 * units at risk of wastage, USD value at risk, and recommended action.
 */
export function ExpiryTable({
  assessments,
  facilities,
  medicines,
  actionFilter,
  facilityFilter,
  onResetFilters,
}: ExpiryTableProps) {
  const [sortField, setSortField] = useState<ExpirySortField>('daysUntilExpiry');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const facilityMap = useMemo(() => new Map(facilities.map((f) => [f.id, f])), [facilities]);
  const medicineMap = useMemo(() => new Map(medicines.map((m) => [m.id, m])), [medicines]);

  const toggleSort = (field: ExpirySortField) => {
    setPage(1);
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'daysUntilExpiry' ? 'asc' : 'desc');
    }
  };

  const rows = useMemo(() => {
    return assessments
      .filter((row) => {
        if (actionFilter !== 'all' && row.recommendedAction !== actionFilter) return false;
        if (facilityFilter !== 'all' && row.facilityId !== facilityFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const diff = a[sortField] - b[sortField];
        return sortDir === 'asc' ? diff : -diff;
      });
  }, [assessments, actionFilter, facilityFilter, sortField, sortDir]);

  const safePage = Math.min(page, Math.max(1, Math.ceil(rows.length / DEFAULT_TABLE_PAGE_SIZE)));
  const pageRows = rows.slice(
    (safePage - 1) * DEFAULT_TABLE_PAGE_SIZE,
    safePage * DEFAULT_TABLE_PAGE_SIZE,
  );

  const renderIcon = (field: ExpirySortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-[#0F5C5C]" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-[#0F5C5C]" aria-hidden="true" />
    );
  };

  if (rows.length === 0) {
    return (
      <EmptyState
        title="No batches match the active filters"
        description="Reset the disposition action or facility filter to inspect all FEFO batch forecasts."
        actionLabel="Reset filters"
        onAction={onResetFilters}
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-[#E2E6EC] bg-white">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse text-left text-sm">
          <caption className="sr-only">
            Batch-level FEFO medicine expiry risk assessment across facilities
          </caption>
          <thead className="border-b border-[#E2E6EC] bg-[#F7F8FA] text-xs font-semibold text-[#334155]">
            <tr>
              <th scope="col" className="px-4 py-2.5">
                Batch &amp; Medicine
              </th>
              <th scope="col" className="px-4 py-2.5">
                Facility
              </th>
              <th scope="col" className="px-4 py-2.5">
                Risk
              </th>
              <th
                scope="col"
                aria-sort={
                  sortField === 'daysUntilExpiry'
                    ? sortDir === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                }
                className="px-4 py-2.5 text-right"
              >
                <button
                  type="button"
                  onClick={() => toggleSort('daysUntilExpiry')}
                  className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                >
                  Expiry Date {renderIcon('daysUntilExpiry')}
                </button>
              </th>
              <th scope="col" className="px-4 py-2.5 text-right">
                Total / Consumed
              </th>
              <th
                scope="col"
                aria-sort={
                  sortField === 'unitsAtRisk'
                    ? sortDir === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                }
                className="px-4 py-2.5 text-right"
              >
                <button
                  type="button"
                  onClick={() => toggleSort('unitsAtRisk')}
                  className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                >
                  At Risk {renderIcon('unitsAtRisk')}
                </button>
              </th>
              <th
                scope="col"
                aria-sort={
                  sortField === 'valueAtRiskUsd'
                    ? sortDir === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                }
                className="px-4 py-2.5 text-right"
              >
                <button
                  type="button"
                  onClick={() => toggleSort('valueAtRiskUsd')}
                  className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                >
                  Value at Risk {renderIcon('valueAtRiskUsd')}
                </button>
              </th>
              <th scope="col" className="px-4 py-2.5">
                Recommended Action
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E6EC]">
            {pageRows.map((row) => {
              const med = medicineMap.get(row.medicineId);
              const fac = facilityMap.get(row.facilityId);
              const unit = med?.unit ?? 'units';
              return (
                <tr key={row.batchId} className="hover:bg-[#F7F8FA]">
                  <td className="px-4 py-2.5">
                    <span className="block font-medium text-[#0F172A]">
                      {med?.name ?? row.medicineId}
                    </span>
                    <span className="block font-mono text-xs text-[#526071]">
                      Lot {row.batchNumber} · {med?.aliasCode ?? ''}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-[#334155]">
                    {fac ? `Facility ${fac.code} · ${fac.name}` : row.facilityId}
                  </td>
                  <td className="px-4 py-2.5">
                    <RiskIndicator level={row.riskLevel} compact />
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                    <span className="block text-[#0F172A]">{formatShortDate(row.expiryDate)}</span>
                    <span
                      className={`block text-[11px] ${
                        row.daysUntilExpiry <= 0 ? 'font-semibold text-[#B91C1C]' : 'text-[#526071]'
                      }`}
                    >
                      {row.daysUntilExpiry <= 0
                        ? `Expired ${Math.abs(row.daysUntilExpiry)}d ago`
                        : `In ${row.daysUntilExpiry}d`}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-[#334155]">
                    {row.totalUnits} / {row.unitsConsumedBeforeExpiry} {unit}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums">
                    {row.unitsAtRisk > 0 ? (
                      <span className="text-[#B45309]">
                        {row.unitsAtRisk} {unit}
                      </span>
                    ) : (
                      <span className="font-normal text-[#526071]">0</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-[#0F172A]">
                    {row.valueAtRiskUsd > 0 ? formatUsd(row.valueAtRiskUsd) : '—'}
                  </td>
                  <td className="px-4 py-2.5">
                    <ExpiryActionLabel action={row.recommendedAction} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pagination
        page={safePage}
        totalItems={rows.length}
        pageSize={DEFAULT_TABLE_PAGE_SIZE}
        onPageChange={setPage}
        label="Expiry risk table pagination"
      />
    </div>
  );
}
