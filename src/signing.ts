import { AuditTrailError } from './errors.js';
import type { Signer, Verifier } from './types.js';

/** A freshly generated Ed25519 key pair. */
export interface SigningKeyPair {
  readonly privateKey: CryptoKey;
  readonly publicKey: CryptoKey;
}

/**
 * Generates an Ed25519 key pair with Web Crypto. Runs in browsers, Node 22+, Deno, Bun
 * and edge runtimes that support Ed25519.
 *
 * @example
 * ```ts
 * const { privateKey, publicKey } = await generateSigningKeyPair();
 * const log = createAuditLog({ signer: createEd25519Signer(privateKey) });
 * ```
 */
export async function generateSigningKeyPair(): Promise<SigningKeyPair> {
  try {
    const pair = await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify']);
    return { privateKey: pair.privateKey, publicKey: pair.publicKey };
  } catch (cause) {
    throw new AuditTrailError(
      'UNSUPPORTED',
      `Ed25519 is not available in this runtime: ${cause instanceof Error ? cause.message : 'unknown error'}`,
    );
  }
}

/**
 * Wraps an Ed25519 private `CryptoKey` as a {@link Signer}.
 *
 * @example
 * ```ts
 * const signer = createEd25519Signer(privateKey);
 * ```
 */
export function createEd25519Signer(privateKey: CryptoKey): Signer {
  return {
    async sign(data) {
      return new Uint8Array(await crypto.subtle.sign('Ed25519', privateKey, data as BufferSource));
    },
  };
}

/**
 * Wraps an Ed25519 public `CryptoKey` as a {@link Verifier}.
 *
 * @example
 * ```ts
 * const verifier = createEd25519Verifier(publicKey);
 * ```
 */
export function createEd25519Verifier(publicKey: CryptoKey): Verifier {
  return {
    async verify(data, signature) {
      return crypto.subtle.verify(
        'Ed25519',
        publicKey,
        signature as BufferSource,
        data as BufferSource,
      );
    },
  };
}
