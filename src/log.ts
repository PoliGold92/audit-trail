import { assertJson } from './canonical.js';
import { buildEntry, checkpointMessage, GENESIS_HASH, isEntryShape } from './entry.js';
import { toBase64Url, utf8 } from './encoding.js';
import { AuditTrailError, throwIfAborted } from './errors.js';
import { createMemoryStore } from './store.js';
import type { AuditEntry, AuditStore, Checkpoint, JsonValue, Signer } from './types.js';

/** Options for {@link createAuditLog}. */
export interface AuditLogOptions {
  /** Where entries live. Defaults to an in-memory store. */
  readonly store?: AuditStore;
  /** Needed only to call {@link AuditLog.checkpoint}. */
  readonly signer?: Signer;
  /** Clock, for tests. Defaults to `() => new Date()`. */
  readonly now?: () => Date;
}

/** An append-only, hash-chained log. */
export interface AuditLog {
  /**
   * Adds a record to the chain and returns it. Calls are serialised, so concurrent
   * `append` calls always produce a consistent chain.
   */
  append(payload: JsonValue, signal?: AbortSignal): Promise<AuditEntry>;
  /** Signs the current head of the chain. Throws `NO_SIGNER` without a signer. */
  checkpoint(signal?: AbortSignal): Promise<Checkpoint>;
  /** Every entry, in order. */
  entries(signal?: AbortSignal): Promise<readonly AuditEntry[]>;
}

/**
 * Creates an audit log. Entries already in the store are continued, not overwritten.
 *
 * @example
 * ```ts
 * const { privateKey } = await generateSigningKeyPair();
 * const log = createAuditLog({ signer: createEd25519Signer(privateKey) });
 * await log.append({ actor: 'alice', action: 'user.delete', resource: 'user/42' });
 * const checkpoint = await log.checkpoint();
 * ```
 */
export function createAuditLog(options: AuditLogOptions = {}): AuditLog {
  const store = options.store ?? createMemoryStore();
  const now = options.now ?? (() => new Date());
  let head: AuditEntry | undefined;
  let loaded = false;
  let queue: Promise<unknown> = Promise.resolve();

  async function loadHead(signal: AbortSignal | undefined): Promise<void> {
    if (loaded) return;
    const all = await store.readAll(signal);
    const last = all.at(-1);
    if (last !== undefined && !isEntryShape(last)) {
      throw new AuditTrailError('STORE_CORRUPT', 'The last stored entry is malformed.');
    }
    head = last;
    loaded = true;
  }

  function serialise<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  }

  return {
    append(payload, signal) {
      return serialise(async () => {
        throwIfAborted(signal);
        assertJson(payload);
        await loadHead(signal);
        const seq = head === undefined ? 0 : head.seq + 1;
        const prevHash = head?.hash ?? GENESIS_HASH;
        const entry = await buildEntry(seq, now().toISOString(), payload, prevHash);
        throwIfAborted(signal);
        await store.append(entry, signal);
        head = entry;
        return entry;
      });
    },
    checkpoint(signal) {
      return serialise(async () => {
        throwIfAborted(signal);
        if (options.signer === undefined) {
          throw new AuditTrailError('NO_SIGNER', 'A signer is required to create checkpoints.');
        }
        await loadHead(signal);
        if (head === undefined) {
          throw new AuditTrailError('INVALID_INPUT', 'Cannot checkpoint an empty log.');
        }
        const timestamp = now().toISOString();
        const message = checkpointMessage(head.seq, head.hash, timestamp);
        const signature = await options.signer.sign(utf8(message), signal);
        return { seq: head.seq, hash: head.hash, timestamp, signature: toBase64Url(signature) };
      });
    },
    entries(signal) {
      return store.readAll(signal);
    },
  };
}
