/**
 * Produce a canonical, key-sorted JSON serialization so semantically identical
 * objects always produce the same hash key.
 *
 * @param value Any JSON-compatible value.
 * @returns Stable serialized string.
 */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalStringify(v)}`).join(',')}}`;
}

/**
 * Synchronous deterministic 64-bit hex hash (dual FNV-1a) safe for Firestore document IDs
 * matching `^[a-zA-Z0-9_-]+$`. Works identically in browsers, Node, and jsdom tests.
 *
 * @param input Structured payload to hash.
 * @param prefix Optional safe cache namespace prefix.
 * @returns Deterministic alphanumeric cache key (<= 64 chars).
 */
export function computeCacheKey(input: unknown, prefix = 'ai'): string {
  const serialized = canonicalStringify(input);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < serialized.length; i += 1) {
    const code = serialized.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'ai';
  const hex1 = h1.toString(16).padStart(8, '0');
  const hex2 = h2.toString(16).padStart(8, '0');
  const lenHex = serialized.length.toString(16).padStart(4, '0');
  return `${safePrefix}_${hex1}${hex2}_${lenHex}`;
}
