import { Link } from 'react-router-dom';
import { formatUsd } from '../../utils/sanitize';

interface RiskSummaryStripProps {
  criticalStockouts: number;
  highStockouts: number;
  totalUnitsAtExpiryRisk: number;
  totalValueAtExpiryRiskUsd: number;
  pendingTransfers: number;
  expiryUnitsRescuable: number;
  pendingProcurements: number;
  pendingProcurementValueUsd: number;
}

/**
 * Clean 4-column tabular KPI strip with single-elevation flat borders and zero nested pill boxes.
 */
export function RiskSummaryStrip({
  criticalStockouts,
  highStockouts,
  totalUnitsAtExpiryRisk,
  totalValueAtExpiryRiskUsd,
  pendingTransfers,
  expiryUnitsRescuable,
  pendingProcurements,
  pendingProcurementValueUsd,
}: RiskSummaryStripProps) {
  return (
    <section
      aria-label="Network risk summary"
      className="grid grid-cols-1 divide-y divide-[#E2E6EC] rounded-lg border border-[#E2E6EC] bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
    >
      <div className="p-5">
        <p className="text-xs font-medium text-[#526071]">Stockout Risk Alerts</p>
        <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#B91C1C]">
          {criticalStockouts}
          <span className="ml-1.5 font-sans text-xs font-medium text-[#526071]">
            critical · {highStockouts} high
          </span>
        </p>
        <p className="mt-1 text-xs text-[#526071]">Projected ≤5 days &amp; ≤10 days</p>
      </div>

      <Link
        to="/expiry"
        className="block p-5 transition-colors hover:bg-[#F7F8FA] focus-visible:z-10"
      >
        <p className="text-xs font-medium text-[#526071]">Units at Expiry Risk</p>
        <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#B45309]">
          {totalUnitsAtExpiryRisk.toLocaleString()}
          <span className="ml-1.5 font-sans text-xs font-medium text-[#526071]">units</span>
        </p>
        <p className="mt-1 font-mono text-xs tabular-nums text-[#526071]">
          {formatUsd(totalValueAtExpiryRiskUsd)} exposure (FEFO)
        </p>
      </Link>

      <Link
        to="/redistribution"
        className="block border-t border-[#E2E6EC] p-5 transition-colors hover:bg-[#F7F8FA] focus-visible:z-10 lg:border-t-0"
      >
        <p className="text-xs font-medium text-[#526071]">Pending Transfers</p>
        <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#0F5C5C]">
          {pendingTransfers}
          <span className="ml-1.5 font-sans text-xs font-medium text-[#526071]">proposals</span>
        </p>
        <p className="mt-1 text-xs text-[#526071]">
          {expiryUnitsRescuable} expiring units rescuable
        </p>
      </Link>

      <Link
        to="/procurement"
        className="block border-t border-[#E2E6EC] p-5 transition-colors hover:bg-[#F7F8FA] focus-visible:z-10 lg:border-t-0"
      >
        <p className="text-xs font-medium text-[#526071]">Procurement Due</p>
        <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#0F172A]">
          {pendingProcurements}
          <span className="ml-1.5 font-sans text-xs font-medium text-[#526071]">orders</span>
        </p>
        <p className="mt-1 font-mono text-xs tabular-nums text-[#526071]">
          Est. {formatUsd(pendingProcurementValueUsd)}
        </p>
      </Link>
    </section>
  );
}
