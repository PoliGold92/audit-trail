/** Any value that survives a JSON round trip unchanged. */
export type JsonValue =
  null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue };

/**
 * One record of the chain. `hash` covers `seq`, `timestamp`, `payload` and `prevHash`,
 * so changing, removing or reordering any record breaks the link that follows it.
 */
export interface AuditEntry {
  /** Zero-based position in the chain. */
  readonly seq: number;
  /** ISO 8601 UTC timestamp of the moment the record was appended. */
  readonly timestamp: string;
  /** The event being recorded: who did what, to which resource. */
  readonly payload: JsonValue;
  /** `hash` of the previous entry, or 64 zeros for the first one. */
  readonly prevHash: string;
  /** SHA-256 (lowercase hex) of the canonical form of the other four fields. */
  readonly hash: string;
}

/**
 * A signed statement "the chain had `seq + 1` entries and the last hash was `hash`".
 * Store checkpoints somewhere an attacker cannot rewrite them: they are what exposes a
 * chain that was cut short or rebuilt from scratch.
 */
export interface Checkpoint {
  /** `seq` of the last entry covered by this checkpoint. */
  readonly seq: number;
  /** `hash` of that entry. */
  readonly hash: string;
  /** ISO 8601 UTC timestamp of the moment the checkpoint was signed. */
  readonly timestamp: string;
  /** Base64url signature of the canonical form of the other three fields. */
  readonly signature: string;
}

/** Signs bytes. Implement it to keep keys in an HSM or a KMS. */
export interface Signer {
  sign(data: Uint8Array, signal?: AbortSignal): Promise<Uint8Array>;
}

/** Verifies signatures made by a {@link Signer}. */
export interface Verifier {
  verify(data: Uint8Array, signature: Uint8Array, signal?: AbortSignal): Promise<boolean>;
}

/** Where entries are kept. The default is in memory; write an adapter for a database or a file. */
export interface AuditStore {
  /** Appends one entry. Must reject if it cannot guarantee the write. */
  append(entry: AuditEntry, signal?: AbortSignal): Promise<void>;
  /** Returns every entry in order. */
  readAll(signal?: AbortSignal): Promise<readonly AuditEntry[]>;
}

/** Why a verification found a problem. */
export type IssueReason =
  'malformed' | 'modified' | 'reordered' | 'deleted' | 'truncated' | 'bad-signature';

/** One problem found by {@link verifyChain}. */
export interface VerifyIssue {
  readonly reason: IssueReason;
  /** Index in the verified array, or `-1` when the problem is not tied to one entry. */
  readonly index: number;
  /** `seq` the problem refers to, when known. */
  readonly seq: number | undefined;
  /** Human-readable description. */
  readonly message: string;
}

/** Result of {@link verifyChain}. */
export interface VerifyReport {
  /** `true` only when no issue was found. */
  readonly ok: boolean;
  /** How many entries were examined. */
  readonly entriesChecked: number;
  /** How many checkpoints were examined. */
  readonly checkpointsChecked: number;
  /** Every problem found, in the order the chain was read. */
  readonly issues: readonly VerifyIssue[];
}
