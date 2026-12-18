import {
  createAuditLog,
  createEd25519Signer,
  createEd25519Verifier,
  generateSigningKeyPair,
  verifyChain,
} from '../../src/index.js';
import type { AuditEntry, Checkpoint, Verifier, VerifyReport } from '../../src/index.js';
import { escapeHtml, query } from './dom.js';

const EVENTS = [
  { actor: 'alice', action: 'login', resource: 'portal' },
  { actor: 'alice', action: 'role.grant', resource: 'user/bob' },
  { actor: 'bob', action: 'export', resource: 'customers.csv' },
  { actor: 'carol', action: 'config.change', resource: 'firewall' },
  { actor: 'alice', action: 'logout', resource: 'portal' },
] as const;

interface State {
  entries: readonly AuditEntry[];
  checkpoint: Checkpoint;
  verifier: Verifier;
}

async function buildState(): Promise<State> {
  const keys = await generateSigningKeyPair();
  const log = createAuditLog({ signer: createEd25519Signer(keys.privateKey) });
  for (const event of EVENTS) await log.append(event);
  return {
    entries: await log.entries(),
    checkpoint: await log.checkpoint(),
    verifier: createEd25519Verifier(keys.publicKey),
  };
}

const ACTIONS: Readonly<Record<string, string>> = {
  edit: 'Edited row 3: actor changed from bob to mallory.',
  delete: 'Deleted row 3 from the log.',
  swap: 'Swapped rows 2 and 3.',
  cut: 'Cut the last two rows off the end.',
  reset: 'Log restored.',
};

function tamper(action: string, entries: readonly AuditEntry[]): readonly AuditEntry[] {
  const copy = [...entries];
  const second = copy[1];
  const third = copy[2];
  if (action === 'edit' && third !== undefined) {
    copy[2] = {
      ...third,
      payload: { actor: 'mallory', action: 'export', resource: 'customers.csv' },
    };
  } else if (action === 'delete') {
    copy.splice(2, 1);
  } else if (action === 'swap' && second !== undefined && third !== undefined) {
    copy[1] = third;
    copy[2] = second;
  } else if (action === 'cut') {
    copy.splice(-2);
  }
  return copy;
}

/**
 * Interactive demo: a signed audit log you can tamper with, and the verifier catching it.
 * Keeps the site contract: returns an element, updates an `aria-live` region, and
 * handles the `playground:load` event.
 */
export function createPlayground(): HTMLElement {
  const root = document.createElement('div');
  root.className = 'playground';
  root.innerHTML = `
    <p class="pg-label" id="pg-help">Pick an attack, then see whether the chain notices.</p>
    <div class="pg-actions" role="group" aria-labelledby="pg-help">
      <button type="button" class="btn" data-act="edit">Edit a row</button>
      <button type="button" class="btn" data-act="delete">Delete a row</button>
      <button type="button" class="btn" data-act="swap">Swap two rows</button>
      <button type="button" class="btn" data-act="cut">Cut the end</button>
      <button type="button" class="btn" data-act="reset">Reset</button>
    </div>
    <ol class="pg-rows" id="pg-rows"></ol>
    <div class="pg-result" aria-live="polite" id="pg-out"></div>`;

  const rows = query<HTMLElement>('#pg-rows', root);
  const out = query<HTMLElement>('#pg-out', root);
  let state: State | undefined;
  let current: readonly AuditEntry[] = [];

  const render = (report: VerifyReport, note: string): void => {
    const broken = new Set(report.issues.map((issue) => issue.seq));
    rows.innerHTML = current
      .map(
        (entry) => `<li class="${broken.has(entry.seq) ? 'pg-row pg-bad' : 'pg-row'}">
          <code>#${String(entry.seq)}</code>
          <span>${escapeHtml(JSON.stringify(entry.payload))}</span>
          <code title="hash">${entry.hash.slice(0, 10)}…</code></li>`,
      )
      .join('');
    out.innerHTML = report.ok
      ? `<p><strong>✔ Chain intact.</strong> ${escapeHtml(note)} ${String(report.entriesChecked)} entries and 1 signed checkpoint verified.</p>`
      : `<p><strong>✖ Tampering detected.</strong> ${escapeHtml(note)}</p><ul>${report.issues
          .map((i) => `<li><code>${i.reason}</code> ${escapeHtml(i.message)}</li>`)
          .join('')}</ul>`;
  };

  const run = async (action: string): Promise<void> => {
    state ??= await buildState();
    current = action === 'reset' ? state.entries : tamper(action, state.entries);
    const report = await verifyChain(current, {
      checkpoints: [state.checkpoint],
      verifier: state.verifier,
    });
    render(report, ACTIONS[action] ?? 'Log restored.');
  };

  root.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-act]');
    if (button?.dataset['act'] !== undefined) void run(button.dataset['act']);
  });
  root.addEventListener('playground:load', (event) => {
    void run((event as CustomEvent<string>).detail);
  });
  void run('reset');
  return root;
}
