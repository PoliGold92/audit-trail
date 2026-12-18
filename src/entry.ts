import { canonicalize } from './canonical.js';
import { sha256Hex } from './encoding.js';
import type { AuditEntry, JsonValue } from './types.js';

/** `prevHash` of the first entry of every chain. */
export const GENESIS_HASH: string = '0'.repeat(64);

/** @internal */
export async function computeEntryHash(
  fields: Pick<AuditEntry, 'seq' | 'timestamp' | 'payload' | 'prevHash'>,
): Promise<string> {
  return sha256Hex(
    canonicalize({
      seq: fields.seq,
      timestamp: fields.timestamp,
      payload: fields.payload,
      prevHash: fields.prevHash,
    }),
  );
}

/** @internal */
export async function buildEntry(
  seq: number,
  timestamp: string,
  payload: JsonValue,
  prevHash: string,
): Promise<AuditEntry> {
  const hash = await computeEntryHash({ seq, timestamp, payload, prevHash });
  return { seq, timestamp, payload, prevHash, hash };
}

/** @internal The exact text a checkpoint signature covers. */
export function checkpointMessage(seq: number, hash: string, timestamp: string): string {
  return canonicalize({ seq, hash, timestamp });
}

const HEX64 = /^[0-9a-f]{64}$/;

/** @internal */
export function isHash(value: unknown): value is string {
  return typeof value === 'string' && HEX64.test(value);
}

/** @internal */
export function isEntryShape(value: unknown): value is AuditEntry {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    Number.isSafeInteger(v['seq']) &&
    (v['seq'] as number) >= 0 &&
    typeof v['timestamp'] === 'string' &&
    'payload' in v &&
    isHash(v['prevHash']) &&
    isHash(v['hash'])
  );
}
