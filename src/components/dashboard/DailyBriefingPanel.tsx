import { FileText, RefreshCw } from 'lucide-react';
import type { AIExplanation } from '../../types';
import { ErrorState } from '../common/StateViews';

interface DailyBriefingPanelProps {
  briefing: AIExplanation | null;
  isLoading: boolean;
  error: string | null;
  criticalCount: number;
  pendingTransfersCount: number;
  expiryUnitsRescuable: number;
  onGenerate: () => void;
}

/**
 * Executive Daily Supply Briefing panel triggered on user action (never auto-fired on every render).
 * Displays a concise deterministic preview immediately and hydrates with Gemini structured synthesis on click.
 */
export function DailyBriefingPanel({
  briefing,
  isLoading,
  error,
  criticalCount,
  pendingTransfersCount,
  expiryUnitsRescuable,
  onGenerate,
}: DailyBriefingPanelProps) {
  return (
    <section
      aria-label="Daily supply briefing"
      className="rounded-lg border border-[#E2E6EC] bg-white p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-[#0F5C5C]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[#0F172A]">Daily Briefing</h2>
          {briefing ? (
            <span className="text-xs text-[#526071]">
              ·{' '}
              {briefing.source === 'gemini'
                ? 'Gemini synthesis'
                : briefing.source === 'cache'
                  ? 'Cached synthesis'
                  : 'Deterministic summary'}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onGenerate}
          disabled={isLoading}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[#CBD3DE] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F1F4F8] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>
            {isLoading
              ? 'Generating...'
              : briefing
                ? 'Refresh briefing'
                : 'Generate AI briefing'}
          </span>
        </button>
      </div>

      <div aria-live="polite" className="mt-3">
        {isLoading ? (
          <div role="status" className="space-y-2">
            <div className="h-4 w-full animate-pulse rounded bg-[#E9EEF3]" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-[#E9EEF3]" />
            <span className="sr-only">Generating daily briefing...</span>
          </div>
        ) : error ? (
          <ErrorState title="Briefing unavailable" message={error} onRetry={onGenerate} />
        ) : briefing ? (
          <div className="space-y-3 text-sm">
            <p className="leading-relaxed text-[#0F172A]">{briefing.summary}</p>
            <div className="grid grid-cols-1 gap-4 border-t border-[#E2E6EC] pt-3 md:grid-cols-2">
              <div>
                <h3 className="text-xs font-semibold text-[#334155]">Key Findings</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[#334155]">
                  {briefing.rootCauses.slice(0, 3).map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-[#334155]">Priority Actions</h3>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs text-[#334155]">
                  {briefing.recommendedActions.slice(0, 3).map((act) => (
                    <li key={act.rank}>
                      {act.action}{' '}
                      <span className="text-[#526071]">({act.ownerRole})</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
            {briefing.fallbackReason ? (
              <p className="text-xs text-[#92400E]">{briefing.fallbackReason}</p>
            ) : null}
          </div>
        ) : (
          <p className="text-sm leading-relaxed text-[#334155]">
            <span className="font-medium text-[#0F172A]">{criticalCount} critical stockouts</span>{' '}
            require attention today (including <span className="font-medium">Medicine X</span> at
            Facility A projected to deplete in ~4 days).{' '}
            <span className="font-medium text-[#0F172A]">
              {pendingTransfersCount} redistribution proposals
            </span>{' '}
            are ready for review, rescuing up to{' '}
            <span className="font-mono tabular-nums">{expiryUnitsRescuable}</span> near-expiry
            units. Generate an AI briefing on demand for a full plain-language synthesis cached by
            network state hash.
          </p>
        )}
      </div>
    </section>
  );
}
