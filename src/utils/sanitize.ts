/**
 * Strip ASCII control characters (preserving tabs/newlines when multiline is allowed)
 * and normalize excessive whitespace from free-text inputs.
 *
 * @param raw Raw user input string.
 * @param maxLength Maximum allowed character count.
 * @returns Sanitized plain text string.
 */
export function sanitizePlainText(raw: string, maxLength: number): string {
  const withoutControls = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  const collapsed = withoutControls.replace(/\s+/g, ' ').trim();
  return collapsed.slice(0, Math.max(0, maxLength));
}

/**
 * Wrap untrusted free-text inside explicit non-executable delimiters to defend
 * against prompt injection attacks. Any attempt to forge closing markers is neutralized.
 *
 * @param userText Untrusted text (e.g., Ask MediFlow question or review note).
 * @param maxLength Maximum allowed characters.
 * @returns Delimited data block safe to embed in a structured prompt.
 */
export function wrapUntrustedPromptData(userText: string, maxLength = 300): string {
  const cleaned = sanitizePlainText(userText, maxLength)
    .replace(/<<<+/g, '‹‹‹')
    .replace(/>>>+/g, '›››');
  return `<<<USER_DATA>>>\n${cleaned}\n<<<END_USER_DATA>>>`;
}

/**
 * Round a numeric value cleanly to a fixed number of decimal places without NaN propagation.
 *
 * @param value Input number.
 * @param decimals Decimal places (default 2).
 * @returns Finite rounded number.
 */
export function roundTo(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Validate a Firestore-safe document ID (`^[a-zA-Z0-9_-]{1,128}$`).
 *
 * @param id Candidate document ID.
 * @returns True if safe.
 */
export function isSafeDocumentId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

/**
 * Format currency in compact USD with tabular numeral readiness.
 *
 * @param amount Dollar amount.
 * @returns Formatted USD string.
 */
export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount)) {
    return '$0';
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: amount >= 100 ? 0 : 2,
  }).format(amount);
}

/**
 * Format days-until-stockout with crisp human text (handles Infinity cleanly).
 *
 * @param days Days remaining.
 * @returns Readable string such as "4.0 d" or "No usage".
 */
export function formatDaysRemaining(days: number): string {
  if (!Number.isFinite(days)) {
    return 'No usage';
  }
  if (days <= 0) {
    return '0 d (Out)';
  }
  if (days > 90) {
    return '90+ d';
  }
  return `${roundTo(days, 1).toFixed(1)} d`;
}
