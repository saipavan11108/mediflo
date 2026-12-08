import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { ReviewNoteSchema } from '../../types';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  variant: 'approve' | 'reject';
  isSubmitting?: boolean;
  requireNote?: boolean;
  onConfirm: (note: string) => Promise<void> | void;
  onClose: () => void;
}

/**
 * WCAG 2.1 AA confirmation dialog with keyboard focus trap, Escape-to-close,
 * focus restoration, and Zod-validated reviewer note input bound via `aria-describedby`.
 */
export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel,
  variant,
  isSubmitting = false,
  requireNote = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const descId = useId();
  const noteId = useId();
  const errorId = useId();

  const [note, setNote] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useFocusTrap(containerRef, isOpen, onClose);

  useEffect(() => {
    if (isOpen) {
      setNote('');
      setValidationError(null);
    }
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = note.trim();
    if (requireNote && trimmed.length < 3) {
      setValidationError('Please enter a brief justification (at least 3 characters).');
      return;
    }
    const parsed = ReviewNoteSchema.safeParse(trimmed);
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? 'Invalid review note.');
      return;
    }
    setValidationError(null);
    await onConfirm(parsed.data);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className="w-full max-w-md rounded-lg border border-[#E2E6EC] bg-white p-6 shadow-sm"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-base font-semibold text-[#0F172A]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close confirmation dialog"
            className="rounded-md p-1.5 text-[#526071] transition-colors hover:bg-[#F1F4F8] hover:text-[#0F172A]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p id={descId} className="mt-2 text-sm leading-relaxed text-[#334155]">
          {description}
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          <div>
            <label htmlFor={noteId} className="block text-xs font-medium text-[#334155]">
              Audit log note {requireNote ? '(required)' : '(optional)'}
            </label>
            <textarea
              id={noteId}
              rows={3}
              maxLength={280}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-invalid={Boolean(validationError)}
              aria-describedby={validationError ? errorId : undefined}
              placeholder={
                variant === 'reject'
                  ? 'Explain why this recommendation is rejected...'
                  : 'Add cold-chain check, courier reference, or sign-off remark...'
              }
              className="mt-1.5 block w-full rounded-md border border-[#CBD3DE] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#0F5C5C]"
            />
            <div className="mt-1 flex items-center justify-between text-xs text-[#526071]">
              {validationError ? (
                <span id={errorId} role="alert" className="text-[#B91C1C]">
                  {validationError}
                </span>
              ) : (
                <span>Recorded immutably with your user identity and timestamp.</span>
              )}
              <span className="font-mono tabular-nums">{note.length}/280</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="min-h-10 rounded-md border border-[#CBD3DE] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] transition-colors hover:bg-[#F1F4F8] whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`min-h-10 rounded-md px-4 py-2 text-sm font-medium text-white transition-colors disabled:opacity-50 whitespace-nowrap ${
                variant === 'approve'
                  ? 'bg-[#0F5C5C] hover:bg-[#0B4747]'
                  : 'bg-[#B91C1C] hover:bg-[#991B1B]'
              }`}
            >
              {isSubmitting ? 'Saving...' : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
