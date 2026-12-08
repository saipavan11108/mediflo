import { useEffect, useState } from 'react';
import { SEARCH_DEBOUNCE_MS } from '../utils/constants';

/**
 * Debounce a rapidly changing filter or search value so tables do not re-filter
 * on every single keystroke.
 *
 * @param value Input value to debounce.
 * @param delayMs Delay in milliseconds (defaults to {@link SEARCH_DEBOUNCE_MS}).
 * @returns Debounced value.
 */
export function useDebouncedValue<T>(value: T, delayMs: number = SEARCH_DEBOUNCE_MS): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
