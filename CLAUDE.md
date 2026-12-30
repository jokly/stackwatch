# stackwatch

A self-hosted tracker of one person's crypto portfolio: exchanges (Bybit so far, and none is needed), stablecoins in EVM protocols (Zerion) and manual records, in USD, as a web dashboard and a read-only MCP server. One Cloudflare Worker with D1, on the free plan. What it does and its limits: `README.md`. How to install it: `docs/install.md`. How it counts: `docs/agents/backend.md`.

## Gate

- `scripts/verify` before every commit: format, lint, types, the debt list, the tests the change reaches, the build and e2e when the app's code changed (`--all` runs every test). It switches to the Node in `.node-version` itself. Each step's whole output is in `.verify/<step>.log`.
- Run it once when done, again only after edits. The pre-commit hook runs it without e2e; never `--no-verify`.
- Before it: `/code-review` on the diff (never max or ultra), fix what it confirms.
- While iterating, run only what you touched: `pnpm exec vitest run <file>`, `pnpm exec oxlint <files>`, `pnpm exec oxfmt <files>`; e2e: `pnpm build`, then `pnpm --filter @stackwatch/e2e exec playwright test <spec>` (in a fresh checkout run `pnpm test:e2e` once first: it installs the browser).
- A rejected commit inside `git commit … | tail` looks like a success: the exit code is `tail`'s.
- Limits (file size, `any`, `@ts-*`) are oxlint errors. The debt list `scripts/debt/debt.list` counts them too, and every lint-disable comment. It is empty and only shrinks: fix the code, add no line.

## Work

- Push, deploy and anything in a Cloudflare account: only when the person you work for asks.
- In a checkout shared with another agent, commit your own files by name (`git add <paths>`, never `-A`); never touch or revert someone else's uncommitted edits.
- Commit messages: [Conventional Commits](https://www.conventionalcommits.org), one line: `feat(worker): import Bybit trades`, `fix: …`, `docs: …`.
- The repo is in English: code, comments, interface texts, commits, docs. It is public: no names of people, and in tests no real address, transaction, amount or date of anybody's account.
- Prove a change by running it: command output, a test, a screenshot. Not "should work".
- What it should do, when neither the task nor `README.md` says: ask, do not decide.
- Corrected on something this file or `docs/agents/` should have said: propose the line in the same commit.

## Rules

- Read-only access to every source. No private keys or seed phrases, only public addresses.
- Secrets live in Worker secrets and, on this machine, in `.dev.vars` (not in git). Logs hold no keys and no whole answers of an exchange.
- What comes from outside (a source's answer, a request body, the server's answer in the dashboard) is checked with a zod schema.
- The dashboard and MCP read only D1, never a source. One exception: the price chart of a coin (`use-cases/priceHistory.ts`) asks Bybit or DefiLlama through the Worker while it is open, and stores nothing.

## Packages

| Package | What | Must not |
|---|---|---|
| `packages/core` | the domain: types, rules and calculations; pure functions | import other packages, React, Hono, Drizzle, Workers or Node |
| `packages/contract` | the shapes of the API (zod), shared by the Worker and the dashboard | import other packages |
| `packages/web` | the dashboard (React, Tailwind, TanStack Query) | know the Worker or `core`: it goes through `src/api` and calculates nothing |
| `apps/worker` | what is deployed: the Worker (its layers: `docs/agents/backend.md`), `migrations`, the Cloudflare and Vite configs, `index.html` that loads the dashboard | import the dashboard in the Worker's code |
| `e2e` | Playwright on the production build | |

A package imports only what its `package.json` lists; versions are in the catalog of `pnpm-workspace.yaml`. Between packages: `@stackwatch/core/<folder>/<file>`, never a relative path. A file is named for what it holds within its folder, with no `index.ts` barrels; its test is next to it. `packages/core/src` has a folder per topic, one level deep (`trades`, `deposits`, `charts`…): a new file goes into the topic of what it counts (`docs/agents/backend.md`).

## Read when you touch

| What | Read |
|---|---|
| the Worker's code, `packages/core`, `packages/contract` | `docs/agents/backend.md` |
| the Worker's config, the database, secrets, deploy | `docs/agents/cloudflare.md` |
| the dashboard's code: a screen, a request, a form, an address | `docs/agents/frontend.md` |
| how the dashboard looks: a component, the theme, the states of a screen | `docs/agents/design.md` |
| tests | `docs/agents/tests.md` |
