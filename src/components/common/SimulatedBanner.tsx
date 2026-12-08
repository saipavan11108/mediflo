import { formatShortDate } from '../../utils/date';
import { SIMULATED_REFERENCE_DATE } from '../../utils/constants';

/**
 * Visible, unboxed inline disclaimer clarifying that all inventory data is simulated
 * and all recommendations require authorized human approval (zero patient data).
 */
export function SimulatedBanner({ isLiveAuth }: { isLiveAuth: boolean }) {
  return (
    <div
      aria-label="Simulation and decision-support notice"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[#E2E6EC] bg-[#F1F4F8] px-4 py-2 text-xs text-[#334155] sm:px-6 lg:px-8"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="font-semibold text-[#0F5C5C]">Simulated data</span>
        <span aria-hidden="true">·</span>
        <span>Decision support only — AI never executes transfers or orders</span>
        <span aria-hidden="true" className="hidden md:inline">
          ·
        </span>
        <span className="hidden md:inline">No real patient data</span>
      </div>
      <div className="flex items-center gap-2 font-mono text-[11px] text-[#526071] tabular-nums">
        <span>Snapshot {formatShortDate(SIMULATED_REFERENCE_DATE)}</span>
        <span aria-hidden="true">·</span>
        <span>{isLiveAuth ? 'Firestore synced' : 'Local preview'}</span>
      </div>
    </div>
  );
}
