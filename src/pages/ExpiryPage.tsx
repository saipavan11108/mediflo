import { lazy, Suspense, useId, useMemo, useState } from 'react';
import { ChartSkeleton, TableSkeleton } from '../components/common/Skeleton';
import { ErrorState } from '../components/common/StateViews';
import { ExpiryTable } from '../components/expiry/ExpiryTable';
import { useInventoryData } from '../hooks/useInventoryData';
import type { ExpiryAction } from '../types';
import { formatUsd, roundTo } from '../utils/sanitize';

const FacilityStockChart = lazy(() => import('../components/charts/FacilityStockChart'));

const ACTION_TABS: { value: 'all' | ExpiryAction; label: string }[] = [
  { value: 'all', label: 'All batches' },
  { value: 'redistribute', label: 'Redistribute' },
  { value: 'discount_return', label: 'Discount / Return' },
  { value: 'discard', label: 'Discard' },
  { value: 'use_first', label: 'Use first' },
];

/**
 * FEFO Medicine Expiry Intelligence page showing batch-level consumption vs expiry projections,
 * comparative facility wastage chart (with data table toggle), and actionable dispositions.
 */
export default function ExpiryPage() {
  const { dataset, intelligence, isLoading, error, reloadFromFirestore } = useInventoryData();
  const facFilterId = useId();
  const [actionFilter, setActionFilter] = useState<'all' | ExpiryAction>('all');
  const [facilityFilter, setFacilityFilter] = useState('all');

  const summaryCounts = useMemo(() => {
    const items = intelligence.expiryRisks;
    return {
      atRiskBatches: items.filter((e) => e.unitsAtRisk > 0).length,
      redistributeUnits: roundTo(
        items
          .filter((e) => e.recommendedAction === 'redistribute')
          .reduce((sum, e) => sum + e.unitsAtRisk, 0),
        0,
      ),
      discountUnits: roundTo(
        items
          .filter((e) => e.recommendedAction === 'discount_return')
          .reduce((sum, e) => sum + e.unitsAtRisk, 0),
        0,
      ),
      discardUnits: roundTo(
        items
          .filter((e) => e.recommendedAction === 'discard')
          .reduce((sum, e) => sum + e.unitsAtRisk, 0),
        0,
      ),
      totalValueUsd: roundTo(
        items.reduce((sum, e) => sum + e.valueAtRiskUsd, 0),
        0,
      ),
    };
  }, [intelligence.expiryRisks]);

  const facilityChartRows = useMemo(() => {
    return dataset.facilities.map((fac) => {
      const subset = intelligence.expiryRisks.filter((e) => e.facilityId === fac.id);
      return {
        facilityLabel: `Facility ${fac.code}`,
        consumedBeforeExpiry: Math.round(
          subset.reduce((sum, e) => sum + e.unitsConsumedBeforeExpiry, 0),
        ),
        unitsAtRisk: Math.round(subset.reduce((sum, e) => sum + e.unitsAtRisk, 0)),
        valueAtRiskUsd: Math.round(subset.reduce((sum, e) => sum + e.valueAtRiskUsd, 0)),
      };
    });
  }, [dataset.facilities, intelligence.expiryRisks]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
          Medicine Expiry Intelligence
        </h1>
        <p className="mt-1 text-sm text-[#526071]">
          First-Expiry, First-Out (FEFO) daily depletion simulation estimating units consumed before
          expiry versus projected wastage across all active lots.
        </p>
      </div>

      <section
        aria-label="Expiry summary metrics"
        className="grid grid-cols-1 divide-y divide-[#E2E6EC] rounded-lg border border-[#E2E6EC] bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-[#526071]">Batches with Wastage Risk</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#0F172A]">
            {summaryCounts.atRiskBatches}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-[#526071]">
            {formatUsd(summaryCounts.totalValueUsd)} total exposure
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#526071]">Redistribute Candidates</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#0F5C5C]">
            {summaryCounts.redistributeUnits}
          </p>
          <p className="mt-1 text-xs text-[#526071]">Sufficient shelf life to transfer</p>
        </div>
        <div className="border-t border-[#E2E6EC] p-5 lg:border-t-0">
          <p className="text-xs font-medium text-[#526071]">Discount / Supplier Return</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#B45309]">
            {summaryCounts.discountUnits}
          </p>
          <p className="mt-1 text-xs text-[#526071]">Expiring within ≤21 days</p>
        </div>
        <div className="border-t border-[#E2E6EC] p-5 lg:border-t-0">
          <p className="text-xs font-medium text-[#526071]">Discard (Expired)</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#B91C1C]">
            {summaryCounts.discardUnits}
          </p>
          <p className="mt-1 text-xs text-[#526071]">Excluded from usable stock totals</p>
        </div>
      </section>

      <Suspense fallback={<ChartSkeleton label="Loading expiry exposure chart" />}>
        <FacilityStockChart
          title="FEFO Consumption vs. Expiry Exposure by Facility"
          subtitle="Total simulated units projected to be dispensed prior to expiry compared with unconsumed expiring stock."
          rows={facilityChartRows}
        />
      </Suspense>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filter batches by recommended action"
            className="flex flex-wrap items-center gap-1 rounded-md bg-[#E9EEF3] p-1"
          >
            {ACTION_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setActionFilter(tab.value)}
                aria-pressed={actionFilter === tab.value}
                className={`min-h-8 rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  actionFilter === tab.value
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#334155] hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div>
            <label htmlFor={facFilterId} className="sr-only">
              Filter batches by facility
            </label>
            <select
              id={facFilterId}
              value={facilityFilter}
              onChange={(e) => setFacilityFilter(e.target.value)}
              className="min-h-9 rounded-md border border-[#CBD3DE] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus:border-[#0F5C5C]"
            >
              <option value="all">All facilities</option>
              {dataset.facilities.map((fac) => (
                <option key={fac.id} value={fac.id}>
                  {fac.shortName}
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
          <ExpiryTable
            assessments={intelligence.expiryRisks}
            facilities={dataset.facilities}
            medicines={dataset.medicines}
            actionFilter={actionFilter}
            facilityFilter={facilityFilter}
            onResetFilters={() => {
              setActionFilter('all');
              setFacilityFilter('all');
            }}
          />
        )}
      </div>
    </div>
  );
}
