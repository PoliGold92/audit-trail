import type { AuditEntry, AuditStore } from './types.js';

/**
 * Keeps entries in memory. Good for tests, short-lived processes and the browser;
 * use your own {@link AuditStore} when entries must survive a restart.
 *
 * @example
 * ```ts
 * const store = createMemoryStore();
 * const log = createAuditLog({ store });
 * ```
 */
export function createMemoryStore(initial: readonly AuditEntry[] = []): AuditStore {
  const entries: AuditEntry[] = [...initial];
  return {
    append(entry) {
      entries.push(entry);
      return Promise.resolve();
    },
    readAll() {
      return Promise.resolve([...entries]);
    },
  };
}
