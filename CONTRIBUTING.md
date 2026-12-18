# Contributing

Thanks for helping. The full rules live in the project's development rules document;
these are the essentials.

1. Fork or branch from `main`: `feat/<short-name>` or `fix/<short-name>`.
2. `corepack enable && pnpm install` (Node 22 or newer; `.nvmrc` pins 26).
3. Make the change with tests. Library code in `src/` must stay framework-agnostic: no
   Angular, React, Vue, Svelte, and no `node:*` imports.
4. `pnpm verify` must pass: format, lint, typecheck, tests with at least 90% coverage,
   build and package checks.
5. If the published package changes, add a changeset: `pnpm changeset`.
6. Commit with [Conventional Commits](https://www.conventionalcommits.org) and sign your
   commits. Open a pull request using the template.

Documentation, commit messages and code are written in English.

Security issues: see [SECURITY.md](./SECURITY.md). Never use a public issue.

By contributing you agree that your work is released under the [MIT license](./LICENSE).
