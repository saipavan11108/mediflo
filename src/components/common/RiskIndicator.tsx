import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Info,
  TrendingDown,
  TrendingUp,
  Minus,
} from 'lucide-react';
import type { ApprovalStatus, ExpiryAction, RiskLevel, TrendLabel } from '../../types';

interface RiskIndicatorProps {
  level: RiskLevel;
  compact?: boolean;
}

const RISK_CONFIG: Record<
  RiskLevel,
  { label: string; textClass: string; Icon: typeof AlertOctagon }
> = {
  critical: {
    label: 'Critical',
    textClass: 'text-[#B91C1C]',
    Icon: AlertOctagon,
  },
  high: {
    label: 'High',
    textClass: 'text-[#B45309]',
    Icon: AlertTriangle,
  },
  medium: {
    label: 'Medium',
    textClass: 'text-[#1D4ED8]',
    Icon: Info,
  },
  low: {
    label: 'Low',
    textClass: 'text-[#15803D]',
    Icon: CheckCircle2,
  },
};

/**
 * WCAG 2.1 AA risk indicator that pairs semantic color with a distinct icon
 * and explicit text label — never relying on hue alone or static pill clutter.
 */
export function RiskIndicator({ level, compact = false }: RiskIndicatorProps) {
  const { label, textClass, Icon } = RISK_CONFIG[level];
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${textClass} ${
        compact ? 'text-xs' : 'text-sm'
      }`}
    >
      <Icon className={compact ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0'} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

/** Accessible trend indicator pairing directional icon and plain-language label. */
export function TrendIndicator({ trend }: { trend: TrendLabel }) {
  if (trend === 'rising') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B45309] whitespace-nowrap">
        <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Rising</span>
      </span>
    );
  }
  if (trend === 'falling') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] whitespace-nowrap">
        <TrendingDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Falling</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#526071] whitespace-nowrap">
      <Minus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Stable</span>
    </span>
  );
}

/** Human-readable FEFO expiry action indicator (unboxed inline typography). */
export function ExpiryActionLabel({ action }: { action: ExpiryAction }) {
  const map: Record<ExpiryAction, { label: string; className: string }> = {
    discard: { label: 'Discard (Expired)', className: 'text-[#B91C1C] font-semibold' },
    discount_return: { label: 'Discount / Return', className: 'text-[#B45309] font-semibold' },
    redistribute: { label: 'Redistribute', className: 'text-[#0F5C5C] font-semibold' },
    use_first: { label: 'Use first (FEFO)', className: 'text-[#334155] font-medium' },
  };
  const cfg = map[action];
  return <span className={`text-xs whitespace-nowrap ${cfg.className}`}>{cfg.label}</span>;
}

/** Approval status indicator pairing icon and clear text label. */
export function ApprovalStatusLabel({ status }: { status: ApprovalStatus }) {
  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#15803D] whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Approved</span>
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C] whitespace-nowrap">
        <AlertOctagon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Rejected</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#526071] whitespace-nowrap">
      <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Pending review</span>
    </span>
  );
}
