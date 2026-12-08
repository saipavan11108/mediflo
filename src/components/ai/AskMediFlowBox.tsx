import { useId, useState } from 'react';
import { MessageSquareText, Send, X } from 'lucide-react';
import { useAskMediFlow } from '../../hooks/useAIExplanation';
import { AskQuestionSchema, type CompactMedicineContext } from '../../types';

const SUGGESTED_QUESTIONS = [
  'Which facilities are at risk for Medicine X?',
  'Where can we prevent Medicine Z expiry wastage?',
  'Which medicines need supplier procurement orders?',
];

interface AskMediFlowBoxProps {
  contexts: readonly CompactMedicineContext[];
}

/**
 * Natural-language "Ask MediFlow" query box grounded exclusively in compact
 * pre-computed `/domain` metrics. Treats user text strictly as untrusted data.
 */
export function AskMediFlowBox({ contexts }: AskMediFlowBoxProps) {
  const inputId = useId();
  const errorId = useId();
  const [question, setQuestion] = useState('');
  const [clientError, setClientError] = useState<string | null>(null);
  const { answer, lastQuestion, isLoading, error, submitQuestion, clearAnswer } = useAskMediFlow();

  const handleRun = async (text: string) => {
    const parsed = AskQuestionSchema.safeParse(text);
    if (!parsed.success) {
      setClientError(parsed.error.issues[0]?.message ?? 'Enter 3–300 characters.');
      return;
    }
    setClientError(null);
    await submitQuestion(parsed.data, contexts);
  };

  const activeError = clientError ?? error;

  return (
    <section
      aria-label="Ask MediFlow supply intelligence"
      className="rounded-lg border border-[#E2E6EC] bg-white p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-[#0F5C5C]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[#0F172A]">Ask MediFlow</h2>
        </div>
        <span className="text-xs text-[#526071]">
          Answers strictly from computed simulated supply data
        </span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleRun(question);
        }}
        className="mt-3 flex flex-col gap-2 sm:flex-row"
      >
        <label htmlFor={inputId} className="sr-only">
          Ask a question about medicine stockouts, expiry risk, or transfers
        </label>
        <input
          id={inputId}
          type="text"
          maxLength={300}
          value={question}
          onChange={(e) => {
            setQuestion(e.target.value);
            if (clientError) setClientError(null);
          }}
          aria-invalid={Boolean(activeError)}
          aria-describedby={activeError ? errorId : undefined}
          placeholder='e.g. "Which facilities are at risk for Medicine X?"'
          className="min-h-10 flex-1 rounded-md border border-[#CBD3DE] bg-white px-3.5 py-2 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#0F5C5C]"
        />
        <button
          type="submit"
          disabled={isLoading}
          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-md bg-[#0F5C5C] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0B4747] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isLoading ? 'Analyzing...' : 'Ask'}</span>
        </button>
      </form>

      {activeError ? (
        <p id={errorId} role="alert" className="mt-2 text-xs text-[#B91C1C]">
          {activeError}
        </p>
      ) : null}

      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="text-[#526071]">Examples:</span>
        {SUGGESTED_QUESTIONS.map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => {
              setQuestion(sample);
              void handleRun(sample);
            }}
            className="text-left text-[#0F5C5C] underline-offset-2 hover:underline"
          >
            {sample}
          </button>
        ))}
      </div>

      <div aria-live="polite" className="mt-4">
        {isLoading ? (
          <div role="status" className="space-y-2 border-t border-[#E2E6EC] pt-3">
            <div className="h-4 w-3/4 animate-pulse rounded bg-[#E9EEF3]" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-[#E9EEF3]" />
            <span className="sr-only">Generating answer from supply data...</span>
          </div>
        ) : answer ? (
          <div className="border-t border-[#E2E6EC] pt-4 text-sm">
            <div className="flex items-start justify-between gap-3">
              <p className="text-xs text-[#526071]">
                Question: <span className="font-medium text-[#0F172A]">{lastQuestion}</span> ·{' '}
                <span>
                  {answer.source === 'gemini'
                    ? 'Gemini'
                    : answer.source === 'cache'
                      ? 'Cached'
                      : 'Deterministic fallback'}
                </span>{' '}
                · Confidence: {answer.confidence}
              </p>
              <button
                type="button"
                onClick={clearAnswer}
                aria-label="Clear answer"
                className="rounded p-1 text-[#526071] hover:bg-[#F1F4F8] hover:text-[#0F172A]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-2 leading-relaxed text-[#0F172A]">{answer.summary}</p>
            {answer.rootCauses.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[#334155]">
                {answer.rootCauses.slice(0, 4).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            ) : null}
            {answer.recommendedActions[0] ? (
              <p className="mt-2.5 text-xs text-[#0F5C5C]">
                Top advisory action: {answer.recommendedActions[0].action} (requires{' '}
                {answer.recommendedActions[0].ownerRole}).
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
