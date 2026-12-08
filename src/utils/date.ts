const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

/**
 * Validate whether a string is a valid calendar ISO date (YYYY-MM-DD).
 *
 * @param value Candidate date string.
 * @returns True if well-formed and represents a real calendar date.
 */
export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return false;
  }
  return parsed.toISOString().slice(0, 10) === value;
}

/**
 * Parse a YYYY-MM-DD date string strictly in UTC midnight.
 *
 * @param isoDate ISO calendar date string.
 * @returns UTC Date object.
 */
export function parseUtcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`);
}

/**
 * Format a UTC Date into YYYY-MM-DD.
 *
 * @param date Date object.
 * @returns ISO date string (YYYY-MM-DD).
 */
export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Add an integer number of days to an ISO date string in UTC.
 *
 * @param isoDate Starting YYYY-MM-DD date.
 * @param days Number of days to add (can be negative).
 * @returns Resulting YYYY-MM-DD date string.
 */
export function addDays(isoDate: string, days: number): string {
  const base = parseUtcDate(isoDate);
  const shifted = new Date(base.getTime() + Math.trunc(days) * MS_PER_DAY);
  return toIsoDate(shifted);
}

/**
 * Compute whole UTC day difference (`targetDate - baseDate`).
 *
 * @param baseDate Start YYYY-MM-DD date.
 * @param targetDate End YYYY-MM-DD date.
 * @returns Signed integer day difference.
 */
export function diffDays(baseDate: string, targetDate: string): number {
  const a = parseUtcDate(baseDate).getTime();
  const b = parseUtcDate(targetDate).getTime();
  return Math.round((b - a) / MS_PER_DAY);
}

/**
 * Get UTC day-of-week index (0 = Sunday .. 6 = Saturday) for an ISO date string.
 *
 * @param isoDate YYYY-MM-DD date string.
 * @returns Day of week index 0..6.
 */
export function getDayOfWeek(isoDate: string): number {
  return parseUtcDate(isoDate).getUTCDay();
}

/**
 * Format an ISO date string into a compact human-readable label (e.g. "Dec 12, 2026").
 *
 * @param isoDate YYYY-MM-DD date string or null.
 * @returns Formatted date or em-dash.
 */
export function formatShortDate(isoDate: string | null | undefined): string {
  if (!isoDate || !isValidIsoDate(isoDate)) {
    return '—';
  }
  const date = parseUtcDate(isoDate);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Format an ISO date string into compact chart axis format (e.g. "Dec 12").
 *
 * @param isoDate YYYY-MM-DD date string.
 * @returns Short month/day label.
 */
export function formatAxisDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) {
    return isoDate;
  }
  return parseUtcDate(isoDate).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Format an ISO timestamp into readable UTC date & time for audit logs.
 *
 * @param isoTimestamp Full ISO timestamp.
 * @returns Formatted date-time label.
 */
export function formatTimestamp(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  }) + ' UTC';
}
