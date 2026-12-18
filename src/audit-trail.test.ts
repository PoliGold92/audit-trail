import { describe, expect, it } from 'vitest';
import {
  AuditTrailError,
  canonicalize,
  createAuditLog,
  createEd25519Signer,
  createEd25519Verifier,
  createMemoryStore,
  exportNdjson,
  generateSigningKeyPair,
  GENESIS_HASH,
  importNdjson,
  verifyChain,
} from './index.js';
import type { AuditEntry, AuditLog, Checkpoint, SigningKeyPair } from './index.js';
import { fromBase64Url, toBase64Url } from './encoding.js';
import { computeEntryHash } from './entry.js';

const fixedNow = (): Date => new Date('2026-01-01T00:00:00.000Z');

async function setup(count = 4): Promise<{
  log: AuditLog;
  keys: SigningKeyPair;
  entries: readonly AuditEntry[];
  checkpoint: Checkpoint;
}> {
  const keys = await generateSigningKeyPair();
  const log = createAuditLog({ signer: createEd25519Signer(keys.privateKey), now: fixedNow });
  for (let i = 0; i < count; i++) await log.append({ actor: 'alice', n: i });
  return { log, keys, entries: await log.entries(), checkpoint: await log.checkpoint() };
}

async function rehash(entry: AuditEntry, patch: Partial<AuditEntry>): Promise<AuditEntry> {
  const next = { ...entry, ...patch };
  return { ...next, hash: await computeEntryHash(next) };
}

describe('canonicalize', () => {
  it('sorts keys and removes whitespace', () => {
    expect(canonicalize({ b: 1, a: [true, null, 'x'], c: { z: 1, y: 2 } })).toBe(
      '{"a":[true,null,"x"],"b":1,"c":{"y":2,"z":1}}',
    );
  });
  it('writes booleans and strings', () => {
    expect(canonicalize(false)).toBe('false');
    expect(canonicalize('a"b')).toBe('"a\\"b"');
  });
  it.each([undefined, () => 1, Symbol('x'), 1n, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects %s',
    (value) => {
      expect(() => canonicalize(value)).toThrow(AuditTrailError);
    },
  );
  it('rejects cycles but accepts repeated references', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    expect(() => canonicalize(cyclic)).toThrow(/Cyclic/);
    const shared = { a: 1 };
    expect(canonicalize([shared, shared])).toBe('[{"a":1},{"a":1}]');
  });
});

describe('createAuditLog', () => {
  it('chains entries from the genesis hash', async () => {
    const { entries } = await setup(3);
    expect(entries.map((e) => e.seq)).toEqual([0, 1, 2]);
    expect(entries[0]?.prevHash).toBe(GENESIS_HASH);
    expect(entries[1]?.prevHash).toBe(entries[0]?.hash);
  });

  it('keeps the chain consistent under concurrent appends', async () => {
    const log = createAuditLog();
    await Promise.all(Array.from({ length: 20 }, (_, i) => log.append({ i })));
    const report = await verifyChain(await log.entries());
    expect(report.ok).toBe(true);
    expect(report.entriesChecked).toBe(20);
  });

  it('continues a chain that already exists in the store', async () => {
    const { entries } = await setup(2);
    const log = createAuditLog({ store: createMemoryStore(entries) });
    const next = await log.append({ more: true });
    expect(next.seq).toBe(2);
    expect(next.prevHash).toBe(entries[1]?.hash);
  });

  it('rejects payloads JSON cannot hold, and keeps working afterwards', async () => {
    const log = createAuditLog();
    await expect(log.append({ bad: undefined } as never)).rejects.toMatchObject({
      code: 'INVALID_PAYLOAD',
    });
    expect((await log.append({ ok: 1 })).seq).toBe(0);
  });

  it('honours an aborted signal', async () => {
    const log = createAuditLog();
    const controller = new AbortController();
    controller.abort();
    await expect(log.append({ a: 1 }, controller.signal)).rejects.toMatchObject({
      code: 'ABORTED',
    });
    await expect(log.checkpoint(controller.signal)).rejects.toMatchObject({ code: 'ABORTED' });
    expect(await log.entries()).toHaveLength(0);
  });

  it('refuses to checkpoint without a signer or without entries', async () => {
    await expect(createAuditLog().checkpoint()).rejects.toMatchObject({ code: 'NO_SIGNER' });
    const keys = await generateSigningKeyPair();
    const log = createAuditLog({ signer: createEd25519Signer(keys.privateKey) });
    await expect(log.checkpoint()).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });

  it('refuses to continue a corrupt store', async () => {
    const store = createMemoryStore([{ seq: 'x' } as never]);
    await expect(createAuditLog({ store }).append({ a: 1 })).rejects.toMatchObject({
      code: 'STORE_CORRUPT',
    });
  });

  it('uses the real clock by default', async () => {
    const entry = await createAuditLog().append({ a: 1 });
    expect(Number.isNaN(Date.parse(entry.timestamp))).toBe(false);
  });
});

describe('verifyChain', () => {
  it('accepts an intact chain with its checkpoint', async () => {
    const { entries, checkpoint, keys } = await setup();
    const report = await verifyChain(entries, {
      checkpoints: [checkpoint],
      verifier: createEd25519Verifier(keys.publicKey),
    });
    expect(report).toMatchObject({
      ok: true,
      entriesChecked: 4,
      checkpointsChecked: 1,
      issues: [],
    });
  });

  it('accepts an empty chain', async () => {
    expect((await verifyChain([])).ok).toBe(true);
  });

  it('detects a modified payload', async () => {
    const { entries } = await setup();
    const tampered = entries.map((e, i) => (i === 1 ? { ...e, payload: { actor: 'mallory' } } : e));
    const report = await verifyChain(tampered);
    expect(report.ok).toBe(false);
    expect(report.issues[0]).toMatchObject({ reason: 'modified', index: 1, seq: 1 });
  });

  it('detects a modified entry that was re-hashed, through the next link', async () => {
    const { entries } = await setup();
    const forged = await rehash(entries[1]!, { payload: { actor: 'mallory' } });
    const report = await verifyChain(entries.map((e, i) => (i === 1 ? forged : e)));
    expect(report.issues).toHaveLength(1);
    expect(report.issues[0]).toMatchObject({ reason: 'modified', index: 2 });
  });

  it('detects a deleted entry in the middle', async () => {
    const { entries } = await setup();
    const report = await verifyChain(entries.filter((_, i) => i !== 1));
    expect(report.issues.map((i) => i.reason)).toContain('deleted');
  });

  it('detects a deleted first entry', async () => {
    const { entries } = await setup();
    const report = await verifyChain(entries.slice(1));
    expect(report.issues[0]).toMatchObject({ reason: 'deleted', index: 0 });
  });

  it('detects reordered entries', async () => {
    const { entries } = await setup();
    const swapped = [entries[0], entries[2], entries[1], entries[3]] as AuditEntry[];
    const report = await verifyChain(swapped);
    expect(report.issues.map((i) => i.reason)).toContain('reordered');
  });

  it('detects a duplicated entry', async () => {
    const { entries } = await setup(2);
    const report = await verifyChain([...entries, entries[1]!]);
    expect(report.issues.map((i) => i.reason)).toContain('reordered');
  });

  it('detects malformed entries', async () => {
    const { entries } = await setup(2);
    const report = await verifyChain([entries[0]!, { seq: 1 } as never]);
    expect(report.issues[0]).toMatchObject({ reason: 'malformed', index: 1 });
  });

  it('detects a chain cut short, only thanks to the checkpoint', async () => {
    const { entries, checkpoint, keys } = await setup();
    const cut = entries.slice(0, 2);
    expect((await verifyChain(cut)).ok).toBe(true);
    const report = await verifyChain(cut, {
      checkpoints: [checkpoint],
      verifier: createEd25519Verifier(keys.publicKey),
    });
    expect(report.issues[0]).toMatchObject({ reason: 'truncated' });
  });

  it('detects truncation of an empty chain', async () => {
    const { checkpoint, keys } = await setup();
    const report = await verifyChain([], {
      checkpoints: [checkpoint],
      verifier: createEd25519Verifier(keys.publicKey),
    });
    expect(report.issues[0]?.reason).toBe('truncated');
  });

  it('detects a chain rebuilt from scratch', async () => {
    const { checkpoint, keys } = await setup();
    const forged = createAuditLog({ now: fixedNow });
    for (let i = 0; i < 4; i++) await forged.append({ actor: 'mallory', n: i });
    const report = await verifyChain(await forged.entries(), {
      checkpoints: [checkpoint],
      verifier: createEd25519Verifier(keys.publicKey),
    });
    expect(report.issues[0]).toMatchObject({ reason: 'modified', seq: 3 });
  });

  it('rejects a checkpoint signed with another key', async () => {
    const { entries, checkpoint } = await setup();
    const other = await generateSigningKeyPair();
    const report = await verifyChain(entries, {
      checkpoints: [checkpoint],
      verifier: createEd25519Verifier(other.publicKey),
    });
    expect(report.issues[0]?.reason).toBe('bad-signature');
  });

  it('rejects a checkpoint whose content was edited', async () => {
    const { entries, checkpoint, keys } = await setup();
    const report = await verifyChain(entries, {
      checkpoints: [{ ...checkpoint, timestamp: '2020-01-01T00:00:00.000Z' }],
      verifier: createEd25519Verifier(keys.publicKey),
    });
    expect(report.issues[0]?.reason).toBe('bad-signature');
  });

  it('reports malformed checkpoints and a missing verifier', async () => {
    const { entries, checkpoint } = await setup();
    const malformed = await verifyChain(entries, {
      checkpoints: [
        { ...checkpoint, signature: '***' },
        { ...checkpoint, hash: 'x' },
      ],
    });
    expect(malformed.issues).toHaveLength(2);
    const noVerifier = await verifyChain(entries, { checkpoints: [checkpoint] });
    expect(noVerifier.issues[0]?.message).toMatch(/verifier is required/);
    const notString = await verifyChain(entries, {
      checkpoints: [{ ...checkpoint, signature: 5 as never }],
    });
    expect(notString.issues[0]?.reason).toBe('bad-signature');
  });

  it('flags a checkpoint when the last entries are malformed', async () => {
    const { checkpoint, keys } = await setup();
    const report = await verifyChain([{ seq: 1 } as never], {
      checkpoints: [checkpoint],
      verifier: createEd25519Verifier(keys.publicKey),
    });
    expect(report.issues.map((i) => i.reason)).toContain('truncated');
  });

  it('stops when aborted', async () => {
    const { entries } = await setup();
    const controller = new AbortController();
    controller.abort();
    await expect(verifyChain(entries, { signal: controller.signal })).rejects.toMatchObject({
      code: 'ABORTED',
    });
  });

  it('stops between checkpoints when aborted', async () => {
    const { entries, checkpoint, keys } = await setup(1);
    const controller = new AbortController();
    const verifier = createEd25519Verifier(keys.publicKey);
    const abortingVerifier = {
      verify: async (...args: Parameters<typeof verifier.verify>) => {
        controller.abort();
        return verifier.verify(...args);
      },
    };
    await expect(
      verifyChain(entries, {
        checkpoints: [checkpoint, checkpoint],
        verifier: abortingVerifier,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: 'ABORTED' });
  });
});

describe('NDJSON export', () => {
  it('round-trips entries and checkpoints and still verifies', async () => {
    const { entries, checkpoint, keys } = await setup();
    const text = exportNdjson({ entries, checkpoints: [checkpoint] });
    expect(text.endsWith('\n')).toBe(true);
    const imported = importNdjson(text);
    expect(imported.entries).toEqual(entries);
    const report = await verifyChain(imported.entries, {
      checkpoints: imported.checkpoints,
      verifier: createEd25519Verifier(keys.publicKey),
    });
    expect(report.ok).toBe(true);
  });

  it('exports nothing for an empty log and ignores blank lines', () => {
    expect(exportNdjson({ entries: [], checkpoints: [] })).toBe('');
    expect(importNdjson('\n\n')).toEqual({ entries: [], checkpoints: [] });
  });

  it.each([
    ['not json', 'line 1'],
    ['42', 'line 1'],
    ['{"type":"entry","seq":1}', 'line 1'],
    ['{"type":"other"}', 'line 1'],
    ['{"type":"checkpoint","seq":1}', 'line 1'],
  ])('rejects %s', (text, where) => {
    expect(() => importNdjson(text)).toThrow(where);
  });
});

describe('encoding and signing helpers', () => {
  it('round-trips base64url', () => {
    const bytes = new Uint8Array([251, 255, 0, 1, 2]);
    expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes);
    expect(toBase64Url(bytes)).not.toMatch(/[+/=]/);
    expect(fromBase64Url('a')).toBeUndefined();
    expect(fromBase64Url('a b')).toBeUndefined();
  });

  it('turns an unsupported runtime into UNSUPPORTED', async () => {
    const original = crypto.subtle.generateKey.bind(crypto.subtle);
    crypto.subtle.generateKey = (() => Promise.reject(new Error('nope'))) as never;
    try {
      await expect(generateSigningKeyPair()).rejects.toMatchObject({ code: 'UNSUPPORTED' });
      crypto.subtle.generateKey = (() => Promise.reject(new Error('plain'))) as never;
      await expect(generateSigningKeyPair()).rejects.toMatchObject({ code: 'UNSUPPORTED' });
    } finally {
      crypto.subtle.generateKey = original;
    }
  });
});
