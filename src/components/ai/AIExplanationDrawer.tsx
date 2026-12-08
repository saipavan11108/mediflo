import { useId, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { AIExplanation } from '../../types';
import { formatTimestamp } from '../../utils/date';
import { ErrorState } from '../common/StateViews';

interface AIExplanationDrawerProps {
  isOpen: boolean;
  title: string;
  explanation: AIExplanation | null;
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
}

const SOURCE_LABELS: Record<AIExplanation['source'], string> = {
  gemini: 'Live Gemini analysis',
  cache: 'Cached Gemini analysis',
  fallback: 'Deterministic fallback',
};

/**
 * Accessible slide-over panel displaying Zod-validated structured AI explanations.
 * Implements focus trap, Escape-to-close, and `aria-live="polite"` status announcements.
 */
export function AIExplanationDrawer({
  isOpen,
  title,
  explanation,
  isLoading,
  error,
  onClose,
}: AIExplanationDrawerProps) {
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const headingId = useId();
  useFocusTrap(drawerRef, isOpen, onClose);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/40"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        tabIndex={-1}
        className="flex h-full w-full max-w-xl flex-col border-l border-[#E2E6EC] bg-white shadow-sm"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E6EC] px-6 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#0F5C5C]">AI Decision Intelligence · Advisory</p>
            <h2 id={headingId} className="mt-0.5 truncate text-base font-semibold text-[#0F172A]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI explanation panel"
            className="rounded-md p-1.5 text-[#526071] transition-colors hover:bg-[#F1F4F8] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5" aria-live="polite">
          {isLoading ? (
            <div role="status" className="space-y-4">
              <p className="text-sm text-[#526071]">
                Synthesizing plain-language explanation from verified domain metrics...
              </p>
              <div className="h-20 animate-pulse rounded-md bg-[#E9EEF3]" />
              <div className="h-28 animate-pulse rounded-md bg-[#E9EEF3]" />
              <div className="h-32 animate-pulse rounded-md bg-[#E9EEF3]" />
            </div>
          ) : error ? (
            <ErrorState title="Could not generate explanation" message={error} />
          ) : explanation ? (
            <div className="space-y-6 text-sm text-[#334155]">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#526071]">
                <span className="font-medium text-[#0F172A]">
                  {SOURCE_LABELS[explanation.source]}
                </span>
                <span aria-hidden="true">·</span>
                <span>Confidence: {explanation.confidence}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatTimestamp(explanation.generatedAtIso)}
                </span>
              </div>

              {explanation.source === 'fallback' && explanation.fallbackReason ? (
                <div className="flex items-start gap-2.5 rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{explanation.fallbackReason}</span>
                </div>
              ) : null}

              <section aria-label="Summary">
                <h3 className="text-xs font-semibold text-[#0F172A]">Summary</h3>
                <p className="mt-1.5 leading-relaxed text-[#0F172A]">{explanation.summary}</p>
              </section>

              <section aria-label="Root causes" className="border-t border-[#E2E6EC] pt-4">
                <h3 className="text-xs font-semibold text-[#0F172A]">Root Causes</h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed">
                  {explanation.rootCauses.map((cause, idx) => (
                    <li key={idx}>{cause}</li>
                  ))}
                </ul>
              </section>

              {explanation.affectedFacilities.length > 0 ? (
                <section aria-label="Affected facilities" className="border-t border-[#E2E6EC] pt-4">
                  <h3 className="text-xs font-semibold text-[#0F172A]">Affected Facilities</h3>
                  <p className="mt-1.5 text-sm text-[#334155]">
                    {explanation.affectedFacilities.join(' · ')}
                  </p>
                </section>
              ) : null}

              <section aria-label="Recommended actions" className="border-t border-[#E2E6EC] pt-4">
                <h3 className="text-xs font-semibold text-[#0F172A]">
                  Ranked Recommended Actions (Human Approval Required)
                </h3>
                <ol className="mt-2.5 space-y-3">
                  {explanation.recommendedActions.map((act) => (
                    <li
                      key={act.rank}
                      className="rounded-md border border-[#E2E6EC] bg-[#F7F8FA] p-3.5"
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="font-mono text-xs font-semibold text-[#0F5C5C] tabular-nums">
                          0{act.rank}.
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-[#0F172A]">{act.action}</p>
                          <p className="mt-1 text-xs text-[#334155]">
                            <CheckCircle2
                              className="mr-1 inline h-3.5 w-3.5 text-[#15803D]"
                              aria-hidden="true"
                            />
                            {act.expectedImpact}
                          </p>
                          <p className="mt-1 text-xs text-[#526071]">
                            Approving role: {act.ownerRole}
                          </p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              <section aria-label="Caveats" className="border-t border-[#E2E6EC] pt-4">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                  <Info className="h-3.5 w-3.5 text-[#526071]" aria-hidden="true" />
                  <span>Caveats & Governance</span>
                </h3>
                <ul className="mt-1.5 space-y-1 text-xs text-[#526071]">
                  {explanation.caveats.map((caveat, idx) => (
                    <li key={idx}>· {caveat}</li>
                  ))}
                </ul>
              </section>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-[#E2E6EC] bg-[#F7F8FA] px-6 py-3 text-xs text-[#526071]">
          <span>Grounded strictly in computed /domain results.</span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-9 rounded-md border border-[#CBD3DE] bg-white px-3.5 py-1.5 font-medium text-[#0F172A] hover:bg-[#F1F4F8] whitespace-nowrap"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
