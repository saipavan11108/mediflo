import { useId, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, MessageSquareText, Search } from 'lucide-react';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import type { Facility, RiskAlert, RiskLevel } from '../../types';
import { DEFAULT_TABLE_PAGE_SIZE } from '../../utils/constants';
import { formatShortDate } from '../../utils/date';
import { formatDaysRemaining } from '../../utils/sanitize';
import { Pagination } from '../common/Pagination';
import { RiskIndicator, TrendIndicator } from '../common/RiskIndicator';
import { TableSkeleton } from '../common/Skeleton';
import { EmptyState, ErrorState } from '../common/StateViews';

type SortField = 'riskLevel' | 'daysUntilStockout' | 'currentStock' | 'averageDailyDemand' | 'medicineName' | 'unitsAtExpiryRisk';
type SortDirection = 'asc' | 'desc';

const RISK_RANK: Record<RiskLevel, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

interface StockoutRiskTableProps {
  alerts: readonly RiskAlert[];
  facilities: readonly Facility[];
  selectedAlertId: string;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onSelectForChart: (alert: RiskAlert) => void;
  onExplainAlert: (alert: RiskAlert) => void;
}

/**
 * Accessible, sortable, filterable, paginated stockout risk data table with
 * proper `th scope="col"`, `aria-sort`, debounced search, and non-color-only risk labels.
 */
export function StockoutRiskTable({
  alerts,
  facilities,
  selectedAlertId,
  isLoading = false,
  error = null,
  onRetry,
  onSelectForChart,
  onExplainAlert,
}: StockoutRiskTableProps) {
  const searchId = useId();
  const facilityId = useId();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [riskFilter, setRiskFilter] = useState<'all' | RiskLevel>('all');
  const [facilityFilter, setFacilityFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<SortField>('daysUntilStockout');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [page, setPage] = useState(1);

  const toggleSort = (field: SortField) => {
    setPage(1);
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'unitsAtExpiryRisk' || field === 'averageDailyDemand' ? 'desc' : 'asc');
    }
  };

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return alerts
      .filter((a) => {
        if (riskFilter !== 'all' && a.riskLevel !== riskFilter) return false;
        if (facilityFilter !== 'all' && a.facilityId !== facilityFilter) return false;
        if (!q) return true;
        return (
          a.medicineName.toLowerCase().includes(q) ||
          a.medicineAlias.toLowerCase().includes(q) ||
          a.facilityName.toLowerCase().includes(q) ||
          a.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        let cmp = 0;
        switch (sortField) {
          case 'riskLevel':
            cmp = RISK_RANK[a.riskLevel] - RISK_RANK[b.riskLevel];
            break;
          case 'daysUntilStockout': {
            const da = Number.isFinite(a.daysUntilStockout) ? a.daysUntilStockout : 999999;
            const db = Number.isFinite(b.daysUntilStockout) ? b.daysUntilStockout : 999999;
            cmp = da - db;
            break;
          }
          case 'currentStock':
            cmp = a.currentStock - b.currentStock;
            break;
          case 'averageDailyDemand':
            cmp = a.averageDailyDemand - b.averageDailyDemand;
            break;
          case 'unitsAtExpiryRisk':
            cmp = a.unitsAtExpiryRisk - b.unitsAtExpiryRisk;
            break;
          case 'medicineName':
            cmp = a.medicineName.localeCompare(b.medicineName);
            break;
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [alerts, debouncedSearch, riskFilter, facilityFilter, sortField, sortDir]);

  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / DEFAULT_TABLE_PAGE_SIZE)));
  const pageRows = filtered.slice(
    (safePage - 1) * DEFAULT_TABLE_PAGE_SIZE,
    safePage * DEFAULT_TABLE_PAGE_SIZE,
  );

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-[#0F5C5C]" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-[#0F5C5C]" aria-hidden="true" />
    );
  };

  const getAriaSort = (field: SortField): 'ascending' | 'descending' | 'none' => {
    if (sortField !== field) return 'none';
    return sortDir === 'asc' ? 'ascending' : 'descending';
  };

  const resetFilters = () => {
    setSearch('');
    setRiskFilter('all');
    setFacilityFilter('all');
    setPage(1);
  };

  if (isLoading) return <TableSkeleton rows={7} />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;

  return (
    <section aria-label="Stockout risk table" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-md bg-[#E9EEF3] p-1" role="group" aria-label="Filter by risk level">
          {(['all', 'critical', 'high', 'medium', 'low'] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => {
                setRiskFilter(lvl);
                setPage(1);
              }}
              aria-pressed={riskFilter === lvl}
              className={`min-h-8 rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                riskFilter === lvl
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#334155] hover:text-[#0F172A]'
              }`}
            >
              {lvl === 'all' ? 'All levels' : lvl}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <label htmlFor={searchId} className="sr-only">
              Search medicines or facilities
            </label>
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#526071]"
              aria-hidden="true"
            />
            <input
              id={searchId}
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search medicine or category..."
              className="min-h-9 w-52 rounded-md border border-[#CBD3DE] bg-white py-1.5 pl-8 pr-3 text-xs text-[#0F172A] placeholder:text-[#64748B] focus:border-[#0F5C5C]"
            />
          </div>

          <div>
            <label htmlFor={facilityId} className="sr-only">
              Filter by facility
            </label>
            <select
              id={facilityId}
              value={facilityFilter}
              onChange={(e) => {
                setFacilityFilter(e.target.value);
                setPage(1);
              }}
              className="min-h-9 rounded-md border border-[#CBD3DE] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#0F5C5C]"
            >
              <option value="all">All facilities</option>
              {facilities.map((fac) => (
                <option key={fac.id} value={fac.id}>
                  {fac.shortName}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No inventory records match these filters"
          description="Try clearing your search term or switching back to all risk levels and facilities."
          actionLabel="Reset filters"
          onAction={resetFilters}
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-[#E2E6EC] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <caption className="sr-only">
                Predicted medicine stockout risk across monitored healthcare facilities
              </caption>
              <thead className="border-b border-[#E2E6EC] bg-[#F7F8FA] text-xs font-semibold text-[#334155]">
                <tr>
                  <th scope="col" aria-sort={getAriaSort('medicineName')} className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleSort('medicineName')}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                    >
                      Medicine &amp; Facility {renderSortIcon('medicineName')}
                    </button>
                  </th>
                  <th scope="col" aria-sort={getAriaSort('riskLevel')} className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleSort('riskLevel')}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                    >
                      Risk {renderSortIcon('riskLevel')}
                    </button>
                  </th>
                  <th
                    scope="col"
                    aria-sort={getAriaSort('currentStock')}
                    className="px-4 py-2.5 text-right"
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort('currentStock')}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                    >
                      Usable Stock {renderSortIcon('currentStock')}
                    </button>
                  </th>
                  <th
                    scope="col"
                    aria-sort={getAriaSort('averageDailyDemand')}
                    className="px-4 py-2.5 text-right"
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort('averageDailyDemand')}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                    >
                      Avg / Day {renderSortIcon('averageDailyDemand')}
                    </button>
                  </th>
                  <th
                    scope="col"
                    aria-sort={getAriaSort('daysUntilStockout')}
                    className="px-4 py-2.5 text-right"
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort('daysUntilStockout')}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                    >
                      Days Left {renderSortIcon('daysUntilStockout')}
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Trend
                  </th>
                  <th
                    scope="col"
                    aria-sort={getAriaSort('unitsAtExpiryRisk')}
                    className="px-4 py-2.5 text-right"
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort('unitsAtExpiryRisk')}
                      className="inline-flex items-center gap-1 hover:text-[#0F172A]"
                    >
                      Expiry Risk {renderSortIcon('unitsAtExpiryRisk')}
                    </button>
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC]">
                {pageRows.map((alert) => {
                  const isSelected = alert.id === selectedAlertId;
                  return (
                    <tr
                      key={alert.id}
                      className={`transition-colors ${
                        isSelected ? 'bg-[#EAF3F3]/60' : 'hover:bg-[#F7F8FA]'
                      }`}
                    >
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => onSelectForChart(alert)}
                          className="text-left hover:text-[#0F5C5C]"
                        >
                          <span className="block font-medium text-[#0F172A]">
                            {alert.medicineName}
                          </span>
                          <span className="block text-xs text-[#526071]">
                            Facility {alert.facilityCode} · {alert.facilityName} · {alert.category}
                          </span>
                        </button>
                      </td>
                      <td className="px-4 py-2.5">
                        <RiskIndicator level={alert.riskLevel} compact />
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-[#0F172A]">
                        {alert.currentStock} {alert.unit}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-[#334155]">
                        {alert.averageDailyDemand.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                        <span className="block font-semibold text-[#0F172A]">
                          {formatDaysRemaining(alert.daysUntilStockout)}
                        </span>
                        <span className="block text-[11px] text-[#526071]">
                          {formatShortDate(alert.projectedStockoutDate)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <TrendIndicator trend={alert.trend} />
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">
                        {alert.unitsAtExpiryRisk > 0 ? (
                          <span className="font-semibold text-[#B45309]">
                            {alert.unitsAtExpiryRisk} {alert.unit}
                          </span>
                        ) : (
                          <span className="text-[#526071]">0</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onExplainAlert(alert)}
                          aria-label={`Explain alert for ${alert.medicineAlias} at ${alert.facilityName}`}
                          className="inline-flex min-h-8 items-center gap-1 rounded-md border border-[#CBD3DE] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] transition-colors hover:border-[#0F5C5C] hover:text-[#0F5C5C] whitespace-nowrap"
                        >
                          <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Explain</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={safePage}
            totalItems={filtered.length}
            pageSize={DEFAULT_TABLE_PAGE_SIZE}
            onPageChange={setPage}
            label="Stockout risk table pagination"
          />
        </div>
      )}
    </section>
  );
}
