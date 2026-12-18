<p align="center">
  <img src="docs/assets/banner.svg" alt="@poligold/audit-trail: tamper-evident audit logs for NIS2" width="100%" />
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@poligold/audit-trail"><img alt="npm version" src="https://img.shields.io/npm/v/@poligold/audit-trail?color=7c5cff&label=npm" /></a>
  <a href="https://github.com/PoliGold92/audit-trail/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/PoliGold92/audit-trail/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://sonarcloud.io/project/overview?id=PoliGold92_audit-trail"><img alt="Quality gate" src="https://sonarcloud.io/api/project_badges/measure?project=PoliGold92_audit-trail&metric=alert_status" /></a>
  <img alt="types included" src="https://img.shields.io/badge/types-included-3178c6" />
  <img alt="zero dependencies" src="https://img.shields.io/badge/dependencies-0-22d3b6" />
  <a href="./LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue" /></a>
</p>

<p align="center">
  <a href="https://poligold92.github.io/audit-trail/"><strong>Live playground</strong></a> ·
  <a href="#install">Install</a> · <a href="#use-it-in-your-framework">Examples</a> · <a href="#api">API</a> ·
  <a href="#nis2-what-this-helps-with">NIS2</a>
</p>

---

A tamper-evident audit log for TypeScript. Every record carries the hash of the one before it, and signed checkpoints pin the head of the chain. If anyone edits, deletes, reorders or cuts off a record, `verifyChain` tells you which one and why. It runs in the browser and in Node, with zero dependencies.

```ts
import {
  createAuditLog,
  createEd25519Signer,
  createEd25519Verifier,
  generateSigningKeyPair,
  verifyChain,
} from '@poligold/audit-trail';

const { privateKey, publicKey } = await generateSigningKeyPair();
const log = createAuditLog({ signer: createEd25519Signer(privateKey) });

await log.append({ actor: 'alice', action: 'role.grant', resource: 'user/bob' });
const checkpoint = await log.checkpoint(); // keep it OUTSIDE the log's storage

const report = await verifyChain(await log.entries(), {
  checkpoints: [checkpoint],
  verifier: createEd25519Verifier(publicKey),
});
// { ok: true, entriesChecked: 1, checkpointsChecked: 1, issues: [] }
```

## Why

- **Tamper-evident.** Editing, deleting or reordering any record breaks the chain at a known position.
- **Catches truncation.** A bare hash chain cannot see records removed from the end. Signed checkpoints can.
- **Same hash everywhere.** Records are hashed in canonical JSON (sorted keys, no whitespace, ECMAScript number rules as in RFC 8785), so browser, Node, Deno and Bun agree.
- **No dependencies.** Only Web Crypto: SHA-256 and Ed25519.
- **Bring your own storage and keys.** `AuditStore` and `Signer` are small interfaces: use a database, a file, a KMS or an HSM.
- **Portable evidence.** Export to NDJSON and verify it anywhere.

> [!IMPORTANT]
> This library produces **evidence that logs were not altered**. It does not make anyone NIS2 compliant, and it cannot protect a log from an attacker who holds the signing key or can rewrite both the log and every copy of its checkpoints. Keep the private key and the checkpoints away from the system that writes the log.

## Install

```sh
npm install @poligold/audit-trail
```

Requires Node.js 22+ or a browser with Web Crypto Ed25519 (Chrome 137+, Firefox 129+, Safari 17+). ESM and CommonJS, with types.

## Use it in your framework

<details>
<summary>Angular</summary>

```ts
import { Injectable } from '@angular/core';
import { createAuditLog } from '@poligold/audit-trail';

@Injectable({ providedIn: 'root' })
export class AuditService {
  private readonly log = createAuditLog();
  record(action: string, resource: string) {
    return this.log.append({ action, resource });
  }
}
```

</details>

<details>
<summary>React</summary>

```tsx
import { useMemo } from 'react';
import { createAuditLog } from '@poligold/audit-trail';

export function useAudit() {
  const log = useMemo(() => createAuditLog(), []);
  return (action: string, resource: string) => log.append({ action, resource });
}
```

</details>

<details>
<summary>Vue</summary>

```ts
import { createAuditLog } from '@poligold/audit-trail';

const log = createAuditLog();
export const useAudit = () => ({
  record: (action: string, resource: string) => log.append({ action, resource }),
});
```

</details>

<details>
<summary>Node.js with a file store</summary>

```ts
import { appendFile, readFile } from 'node:fs/promises';
import { createAuditLog, exportNdjson, importNdjson } from '@poligold/audit-trail';
import type { AuditStore } from '@poligold/audit-trail';

const file = 'audit.ndjson';
const store: AuditStore = {
  async append(entry) {
    await appendFile(file, exportNdjson({ entries: [entry], checkpoints: [] }));
  },
  async readAll() {
    return importNdjson(await readFile(file, 'utf8').catch(() => '')).entries;
  },
};
const log = createAuditLog({ store });
```

</details>

## API

| Export                                                          | What it does                                                                                     |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `createAuditLog({ store?, signer?, now? })`                     | Append-only chain: `append(payload)`, `checkpoint()`, `entries()`. Appends are serialised.       |
| `verifyChain(entries, { checkpoints?, verifier?, signal? })`    | Recomputes hashes and checks checkpoints. Returns `{ ok, issues[] }`; never throws on tampering. |
| `generateSigningKeyPair()`                                      | Ed25519 key pair through Web Crypto.                                                             |
| `createEd25519Signer(key)` / `createEd25519Verifier(key)`       | Wrap Web Crypto keys as `Signer` / `Verifier`.                                                   |
| `createMemoryStore(initial?)`                                   | In-memory `AuditStore`.                                                                          |
| `exportNdjson({ entries, checkpoints })` / `importNdjson(text)` | One JSON record per line; the format to hand over to an auditor.                                 |
| `canonicalize(value)`                                           | The canonical JSON used for hashing.                                                             |
| `AuditTrailError`                                               | Thrown for invalid input. Check `error.code`.                                                    |

Issue reasons in a `VerifyReport`: `modified`, `reordered`, `deleted`, `truncated`, `bad-signature`, `malformed`.

| What the attacker does                 | Detected by                |
| -------------------------------------- | -------------------------- |
| Edits a record                         | hash of the record         |
| Edits a record and recomputes its hash | link in the next record    |
| Deletes or reorders records            | sequence numbers and links |
| Removes the last records               | signed checkpoint          |
| Rebuilds the whole chain               | signed checkpoint          |
| Forges a checkpoint                    | Ed25519 signature          |

Not detected: an attacker with the signing key, or one who can also rewrite every stored checkpoint.

## NIS2: what this helps with

The Directive (EU) 2022/2555, art. 21(2), asks essential and important entities for risk-management measures. This library gives technical evidence for:

- **(b) incident handling**: a log you can trust when reconstructing what happened.
- **(f) assessing effectiveness of measures**: a verifiable record that controls and changes were logged.
- **(h) cryptography**: standard SHA-256 hashing and Ed25519 signatures.
- **(i) access control**: tracing who did what.
- **Art. 23 reporting**: an intact timeline to support incident notifications.

It is a building block, not a compliance programme. Legal and organisational duties stay with you.

## How we know it is right

- Unit tests for every kind of tampering listed above, plus concurrency, abort, corrupt stores and malformed imports.
- Coverage above 98% statements and branches; the CI gate fails below 90%.
- ESLint `strictTypeChecked`, strict TypeScript, no `any`, no `eval`, no dependencies to review.

```sh
pnpm install && pnpm verify
```

## Security and supply chain

Published from CI only, with npm provenance and a CycloneDX SBOM attached to each release. CodeQL, Semgrep, Trivy and OpenSSF Scorecard run on every change. Report vulnerabilities privately: see [SECURITY.md](./SECURITY.md).

## Roadmap, contributing, license

- [x] Hash chain, Ed25519 checkpoints, verifier, NDJSON
- [ ] Ready-made adapters (SQLite, IndexedDB, S3 object lock)
- [ ] CLI to verify an export without writing code
- [ ] RFC 3161 timestamp checkpoints
- [ ] Merkle proofs for partial disclosure

See [CONTRIBUTING.md](./CONTRIBUTING.md). MIT licensed.
