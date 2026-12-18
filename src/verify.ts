import {
  checkpointMessage,
  computeEntryHash,
  GENESIS_HASH,
  isEntryShape,
  isHash,
} from './entry.js';
import { fromBase64Url, utf8 } from './encoding.js';
import { throwIfAborted } from './errors.js';
import type {
  AuditEntry,
  Checkpoint,
  IssueReason,
  Verifier,
  VerifyIssue,
  VerifyReport,
} from './types.js';

/** Options for {@link verifyChain}. */
export interface VerifyOptions {
  /** Signed checkpoints to check the chain against. Without them, truncation cannot be detected. */
  readonly checkpoints?: readonly Checkpoint[];
  /** Required to check checkpoint signatures. */
  readonly verifier?: Verifier;
  readonly signal?: AbortSignal;
}

/**
 * Re-computes every hash and compares the chain with the signed checkpoints.
 *
 * It reports (never throws on) tampering: `modified`, `reordered`, `deleted`, `truncated`,
 * `bad-signature` and `malformed`. The hash chain alone proves the entries agree with each
 * other; only checkpoints, kept where the attacker cannot reach, prove nothing was cut
 * off the end or the whole chain rebuilt.
 *
 * @example
 * ```ts
 * const report = await verifyChain(await log.entries(), {
 *   checkpoints: [checkpoint],
 *   verifier: createEd25519Verifier(publicKey),
 * });
 * if (!report.ok) console.warn(report.issues);
 * ```
 */
export async function verifyChain(
  entries: readonly AuditEntry[],
  options: VerifyOptions = {},
): Promise<VerifyReport> {
  const issues: VerifyIssue[] = [];
  const add = (
    reason: IssueReason,
    index: number,
    seq: number | undefined,
    message: string,
  ): void => {
    issues.push({ reason, index, seq, message });
  };

  let previous: AuditEntry | undefined;
  for (const [index, entry] of entries.entries()) {
    throwIfAborted(options.signal);
    if (!isEntryShape(entry)) {
      add('malformed', index, undefined, `Entry ${String(index)} is not a valid audit entry.`);
      previous = undefined;
      continue;
    }
    checkSequence(entry, previous, index, add);
    const expectedPrev = previous?.hash ?? GENESIS_HASH;
    const recomputed = await computeEntryHash(entry);
    if (recomputed !== entry.hash) {
      add('modified', index, entry.seq, `Entry ${String(entry.seq)} does not match its hash.`);
    } else if (entry.prevHash !== expectedPrev && previous?.seq === entry.seq - 1) {
      add(
        'modified',
        index,
        entry.seq,
        `Entry ${String(entry.seq)} does not follow the previous entry.`,
      );
    }
    previous = entry;
  }

  const checkpoints = options.checkpoints ?? [];
  for (const checkpoint of checkpoints) {
    throwIfAborted(options.signal);
    await checkCheckpoint(checkpoint, entries, options.verifier, add);
  }

  return {
    ok: issues.length === 0,
    entriesChecked: entries.length,
    checkpointsChecked: checkpoints.length,
    issues,
  };
}

type AddIssue = (
  reason: IssueReason,
  index: number,
  seq: number | undefined,
  message: string,
) => void;

function checkSequence(
  entry: AuditEntry,
  previous: AuditEntry | undefined,
  index: number,
  add: AddIssue,
): void {
  const expected = previous === undefined ? (index === 0 ? 0 : undefined) : previous.seq + 1;
  if (expected === undefined || entry.seq === expected) return;
  const gap = previous === undefined ? entry.seq > 0 : entry.seq > expected;
  if (gap) {
    add('deleted', index, entry.seq, `Entries before seq ${String(entry.seq)} are missing.`);
  } else {
    add('reordered', index, entry.seq, `Entry ${String(entry.seq)} is out of order.`);
  }
}

async function checkCheckpoint(
  checkpoint: Checkpoint,
  entries: readonly AuditEntry[],
  verifier: Verifier | undefined,
  add: AddIssue,
): Promise<void> {
  const signature =
    typeof checkpoint.signature === 'string' ? fromBase64Url(checkpoint.signature) : undefined;
  const wellFormed =
    Number.isSafeInteger(checkpoint.seq) &&
    isHash(checkpoint.hash) &&
    typeof checkpoint.timestamp === 'string';
  if (!wellFormed || signature === undefined) {
    add('bad-signature', -1, undefined, 'A checkpoint is malformed.');
    return;
  }
  if (verifier === undefined) {
    add('bad-signature', -1, checkpoint.seq, 'A verifier is required to check checkpoints.');
    return;
  }
  const message = utf8(checkpointMessage(checkpoint.seq, checkpoint.hash, checkpoint.timestamp));
  if (!(await verifier.verify(message, signature))) {
    add(
      'bad-signature',
      -1,
      checkpoint.seq,
      `Checkpoint ${String(checkpoint.seq)} has an invalid signature.`,
    );
    return;
  }
  const last = entries.at(-1);
  if (last === undefined || !isEntryShape(last) || last.seq < checkpoint.seq) {
    add(
      'truncated',
      -1,
      checkpoint.seq,
      `The chain ends before checkpoint ${String(checkpoint.seq)}.`,
    );
    return;
  }
  const covered = entries.find((entry) => isEntryShape(entry) && entry.seq === checkpoint.seq);
  if (covered?.hash !== checkpoint.hash) {
    add(
      'modified',
      -1,
      checkpoint.seq,
      `Entry ${String(checkpoint.seq)} differs from the checkpoint.`,
    );
  }
}
