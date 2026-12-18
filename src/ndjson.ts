import { isEntryShape, isHash } from './entry.js';
import { AuditTrailError } from './errors.js';
import type { AuditEntry, Checkpoint } from './types.js';

/** The content of an export. */
export interface AuditExport {
  readonly entries: readonly AuditEntry[];
  readonly checkpoints: readonly Checkpoint[];
}

/**
 * Writes entries and checkpoints as NDJSON: one JSON object per line, each tagged with
 * `type: "entry"` or `type: "checkpoint"`. Easy to ship to an auditor or append to a file.
 *
 * @example
 * ```ts
 * const text = exportNdjson({ entries: await log.entries(), checkpoints: [checkpoint] });
 * ```
 */
export function exportNdjson(data: AuditExport): string {
  const lines = [
    ...data.entries.map((entry) => JSON.stringify({ type: 'entry', ...entry })),
    ...data.checkpoints.map((checkpoint) => JSON.stringify({ type: 'checkpoint', ...checkpoint })),
  ];
  return lines.length === 0 ? '' : `${lines.join('\n')}\n`;
}

/**
 * Reads text written by {@link exportNdjson}. Throws `INVALID_INPUT` on a malformed line
 * and never evaluates anything: it only parses JSON.
 *
 * @example
 * ```ts
 * const { entries, checkpoints } = importNdjson(text);
 * const report = await verifyChain(entries, { checkpoints, verifier });
 * ```
 */
export function importNdjson(text: string): AuditExport {
  const entries: AuditEntry[] = [];
  const checkpoints: Checkpoint[] = [];
  const lines = text.split('\n');
  for (const [i, line] of lines.entries()) {
    if (line.trim() === '') continue;
    const where = `line ${String(i + 1)}`;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new AuditTrailError('INVALID_INPUT', `Invalid JSON at ${where}.`);
    }
    if (typeof parsed !== 'object' || parsed === null) {
      throw new AuditTrailError('INVALID_INPUT', `Expected an object at ${where}.`);
    }
    const { type, ...rest } = parsed as Record<string, unknown>;
    if (type === 'entry' && isEntryShape(rest)) {
      entries.push(rest);
    } else if (type === 'checkpoint' && isCheckpointShape(rest)) {
      checkpoints.push(rest);
    } else {
      throw new AuditTrailError('INVALID_INPUT', `Unrecognised record at ${where}.`);
    }
  }
  return { entries, checkpoints };
}

function isCheckpointShape(
  value: Record<string, unknown>,
): value is Record<string, unknown> & Checkpoint {
  return (
    Number.isSafeInteger(value['seq']) &&
    isHash(value['hash']) &&
    typeof value['timestamp'] === 'string' &&
    typeof value['signature'] === 'string'
  );
}
