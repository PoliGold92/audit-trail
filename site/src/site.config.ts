/**
 * Everything that is specific to one library lives here and in `playground.ts`.
 * The rest of the site is generic: edit this file, the playground and the README, and the
 * documentation site is ready.
 */
interface Stat {
  readonly value: number;
  readonly label: string;
  readonly suffix: string;
  readonly decimals?: number;
}

interface DemoLine {
  readonly code: string;
  readonly out: string;
  readonly ok: boolean;
}

export const site = {
  name: '@poligold/audit-trail',
  packageName: '@poligold/audit-trail',
  mainExport: 'createAuditLog',
  version: '0.1',
  tagline: 'Tamper-evident audit logs for NIS2, in the browser and in Node.',
  description:
    'A hash-chained, Ed25519-checkpointed log with zero dependencies. If someone edits, deletes, reorders or cuts off a record, verification tells you which one and why.',
  repo: 'https://github.com/PoliGold92/audit-trail',
  npm: 'https://www.npmjs.com/package/@poligold/audit-trail',
  requirements:
    'Requires Node.js 22 or newer, or a browser with Web Crypto Ed25519. Ships ESM and CommonJS with type definitions.',
  badges: ['MIT', 'Zero dependencies', 'ESM + CJS', 'NIS2 art. 21'],
  stats: [
    { value: 0, label: 'dependencies', suffix: '' },
    { value: 98, label: 'test coverage', suffix: '%' },
    { value: 6, label: 'kinds of tampering caught', suffix: '' },
  ] as readonly Stat[],
  featuresTitle: 'Why this library',
  featuresLead: 'Evidence you can hand to an auditor, without a log platform.',
  features: [
    {
      icon: '⛓',
      title: 'Tamper-evident chain',
      text: 'Each record hashes the previous one, so any edit, deletion or reordering breaks the chain.',
    },
    {
      icon: '✍',
      title: 'Signed checkpoints',
      text: 'Ed25519 checkpoints catch what hashes alone cannot: a chain cut short or rebuilt.',
    },
    {
      icon: '🌐',
      title: 'Browser and Node',
      text: 'Only Web Crypto and canonical JSON (RFC 8785 rules): the same hash in every runtime.',
    },
    {
      icon: '🛡',
      title: 'Supply chain you can audit',
      text: 'Zero dependencies, published from CI with provenance and a CycloneDX SBOM.',
    },
  ],
  demo: [
    {
      code: "await log.append({ actor: 'alice', action: 'role.grant' })",
      out: 'entry #1 chained to #0',
      ok: true,
    },
    {
      code: 'await verifyChain(entries, { checkpoints, verifier })',
      out: '{ ok: true, entriesChecked: 5 }',
      ok: true,
    },
    {
      code: 'await verifyChain(tamperedEntries, { checkpoints, verifier })',
      out: "issue: 'modified' at entry #2",
      ok: false,
    },
  ] as readonly DemoLine[],
  install: [
    { label: 'npm', code: 'npm install @poligold/audit-trail' },
    { label: 'pnpm', code: 'pnpm add @poligold/audit-trail' },
    { label: 'yarn', code: 'yarn add @poligold/audit-trail' },
    { label: 'bun', code: 'bun add @poligold/audit-trail' },
    {
      label: 'Browser',
      code: `<script type="module">\n  import { createAuditLog } from 'https://esm.sh/@poligold/audit-trail';\n</script>`,
    },
  ],
  examples: [
    {
      label: 'Node.js',
      language: 'ts',
      file: 'audit.ts',
      code: `import {
  createAuditLog,
  createEd25519Signer,
  createEd25519Verifier,
  generateSigningKeyPair,
  verifyChain,
} from '@poligold/audit-trail';

const { privateKey, publicKey } = await generateSigningKeyPair();
const log = createAuditLog({ signer: createEd25519Signer(privateKey) });

await log.append({ actor: 'alice', action: 'user.delete', resource: 'user/42' });
const checkpoint = await log.checkpoint(); // store it somewhere else

const report = await verifyChain(await log.entries(), {
  checkpoints: [checkpoint],
  verifier: createEd25519Verifier(publicKey),
});
console.log(report.ok);`,
    },
    {
      label: 'Angular',
      language: 'ts',
      file: 'audit.service.ts',
      code: `import { Injectable } from '@angular/core';
import { createAuditLog } from '@poligold/audit-trail';

@Injectable({ providedIn: 'root' })
export class AuditService {
  private readonly log = createAuditLog();
  record(action: string, resource: string) {
    return this.log.append({ action, resource });
  }
}`,
    },
    {
      label: 'React',
      language: 'tsx',
      file: 'useAudit.ts',
      code: `import { useMemo } from 'react';
import { createAuditLog } from '@poligold/audit-trail';

export function useAudit() {
  const log = useMemo(() => createAuditLog(), []);
  return (action: string, resource: string) => log.append({ action, resource });
}`,
    },
    {
      label: 'Vue',
      language: 'ts',
      file: 'useAudit.ts',
      code: `import { createAuditLog } from '@poligold/audit-trail';

const log = createAuditLog();
export const useAudit = () => ({
  record: (action: string, resource: string) => log.append({ action, resource }),
});`,
    },
  ],
  api: [
    {
      name: 'createAuditLog(options?)',
      returns: 'AuditLog',
      text: 'Creates an append-only chain with append, checkpoint and entries. Options: store, signer, now.',
    },
    {
      name: 'verifyChain(entries, options?)',
      returns: 'Promise<VerifyReport>',
      text: 'Re-computes every hash and checks the checkpoints. Reports modified, reordered, deleted, truncated, bad-signature and malformed.',
    },
    {
      name: 'generateSigningKeyPair()',
      returns: 'Promise<SigningKeyPair>',
      text: 'Generates an Ed25519 key pair with Web Crypto.',
    },
    {
      name: 'createEd25519Signer(key) / createEd25519Verifier(key)',
      returns: 'Signer / Verifier',
      text: 'Wrap Web Crypto keys. Implement the interfaces yourself to use a KMS or an HSM.',
    },
    {
      name: 'exportNdjson(data) / importNdjson(text)',
      returns: 'string / AuditExport',
      text: 'Portable one-record-per-line format to hand over to an auditor.',
    },
    {
      name: 'createMemoryStore(initial?)',
      returns: 'AuditStore',
      text: 'In-memory store. Write an AuditStore adapter to persist entries.',
    },
    {
      name: 'canonicalize(value)',
      returns: 'string',
      text: 'Canonical JSON used for hashing: sorted keys, no whitespace.',
    },
  ],
  faq: [
    {
      q: 'Does this make me NIS2 compliant?',
      a: 'No. No library can. It produces verifiable evidence that supports measures such as incident handling and effectiveness assessment under art. 21(2).',
    },
    {
      q: 'Why do I need checkpoints?',
      a: 'A hash chain proves the records agree with each other. Someone who can rewrite the whole log can rebuild a valid chain. A signed checkpoint stored elsewhere exposes that.',
    },
    {
      q: 'Where do I keep the private key?',
      a: 'In a KMS or HSM if you can: implement the Signer interface. Never store the key next to the log.',
    },
  ],
} as const;
