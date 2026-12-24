/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const SENSITIVE_KEY_PATTERN =
  /pass(word|phrase)?|secret|token|api[-_]?key|auth(orization)?|cookie|credential|session[-_]?id|private[-_]?key|bearer/i;

const BEARER_VALUE_PATTERN = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi;

function sanitizeValue(value: unknown, seen: WeakSet<object>, depth: number): unknown {
  if (depth > 4) {
    return '[Truncated]';
  }
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    return value.replace(BEARER_VALUE_PATTERN, 'Bearer [REDACTED]');
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (typeof value === 'function') {
    return `[Function ${value.name || 'anonymous'}]`;
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message.replace(BEARER_VALUE_PATTERN, 'Bearer [REDACTED]'),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeValue(item, seen, depth + 1));
  }
  if (typeof value === 'object') {
    if (seen.has(value)) {
      return '[Circular]';
    }
    seen.add(value);
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = SENSITIVE_KEY_PATTERN.test(key)
        ? '[REDACTED]'
        : sanitizeValue(entry, seen, depth + 1);
    }
    return out;
  }
  return String(value);
}

/**
 * Strips sensitive keys and bearer tokens before log entries are stored.
 */
export function sanitizeMetadata(
  metadata?: Record<string, unknown>,
): Readonly<Record<string, unknown>> | undefined {
  if (!metadata) {
    return undefined;
  }
  return sanitizeValue(metadata, new WeakSet(), 0) as Readonly<Record<string, unknown>>;
}

export function sanitizeMessage(message: string): string {
  return message.replace(BEARER_VALUE_PATTERN, 'Bearer [REDACTED]');
}
