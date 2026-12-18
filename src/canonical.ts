import { AuditTrailError } from './errors.js';
import type { JsonValue } from './types.js';

/**
 * Serialises a JSON value in a canonical form: object keys sorted by UTF-16 code unit,
 * no whitespace, numbers and strings as `JSON.stringify` writes them (the ECMAScript
 * rules that RFC 8785 adopts). The same value always gives the same text, in every runtime.
 *
 * Throws `INVALID_PAYLOAD` for anything JSON cannot represent: `undefined`, functions,
 * symbols, bigint, `NaN`, infinities and cycles.
 *
 * @example
 * ```ts
 * canonicalize({ b: 1, a: [true, null] }); // '{"a":[true,null],"b":1}'
 * ```
 */
export function canonicalize(value: unknown): string {
  return write(value, new Set<object>());
}

function write(value: unknown, seen: Set<object>): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'string':
      return JSON.stringify(value);
    case 'number':
      if (!Number.isFinite(value)) {
        throw new AuditTrailError('INVALID_PAYLOAD', 'Numbers must be finite.');
      }
      return JSON.stringify(value);
    case 'object':
      return writeObject(value, seen);
    default:
      throw new AuditTrailError(
        'INVALID_PAYLOAD',
        `Cannot serialise a value of type ${typeof value}.`,
      );
  }
}

function writeObject(value: object, seen: Set<object>): string {
  if (seen.has(value)) {
    throw new AuditTrailError('INVALID_PAYLOAD', 'Cyclic structures cannot be serialised.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const items: unknown[] = value as unknown[];
      return `[${items.map((item) => write(item, seen)).join(',')}]`;
    }
    const record = value as Record<string, unknown>;
    const parts = Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${write(record[key], seen)}`);
    return `{${parts.join(',')}}`;
  } finally {
    seen.delete(value);
  }
}

/** @internal Narrows a canonicalisable value; the check is the serialisation itself. */
export function assertJson(value: unknown): asserts value is JsonValue {
  canonicalize(value);
}
