/** Machine-readable cause of an {@link AuditTrailError}. */
export type AuditTrailErrorCode =
  'INVALID_PAYLOAD' | 'INVALID_INPUT' | 'NO_SIGNER' | 'STORE_CORRUPT' | 'ABORTED' | 'UNSUPPORTED';

/**
 * Error thrown by this library. Check `code` instead of parsing `message`.
 *
 * @example
 * ```ts
 * try {
 *   await log.append({ bad: undefined });
 * } catch (error) {
 *   if (error instanceof AuditTrailError) console.warn(error.code);
 * }
 * ```
 */
export class AuditTrailError extends Error {
  readonly code: AuditTrailErrorCode;

  constructor(code: AuditTrailErrorCode, message: string) {
    super(message);
    this.name = 'AuditTrailError';
    this.code = code;
  }
}

/** @internal */
export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) {
    throw new AuditTrailError('ABORTED', 'The operation was aborted.');
  }
}
