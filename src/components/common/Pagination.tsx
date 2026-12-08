import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
  page: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  label?: string;
}

/** Keyboard-operable pagination bar with tabular item range readouts. */
export function Pagination({
  page,
  totalItems,
  pageSize,
  onPageChange,
  label = 'Table pagination',
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) {
    return null;
  }

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  return (
    <nav
      aria-label={label}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E6EC] bg-white px-4 py-3 text-xs text-[#526071]"
    >
      <p className="tabular-nums">
        Showing <span className="font-medium text-[#0F172A]">{start}</span>–
        <span className="font-medium text-[#0F172A]">{end}</span> of{' '}
        <span className="font-medium text-[#0F172A]">{totalItems}</span>
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[#E2E6EC] bg-white px-3 py-1.5 font-medium text-[#0F172A] transition-colors hover:bg-[#F1F4F8] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Previous
        </button>
        <span className="px-2 font-mono tabular-nums text-[#334155]" aria-current="page">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[#E2E6EC] bg-white px-3 py-1.5 font-medium text-[#0F172A] transition-colors hover:bg-[#F1F4F8] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
