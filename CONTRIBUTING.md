# Contributing to stackwatch

Fixes, new exchanges and better words are all welcome. One person runs this project in their free time: an answer may take a while, and not every idea will be taken.

**Never send real data**, in an issue, a pull request, a test or a screenshot: no addresses, transactions, amounts, API keys, tokens, or answers of an exchange as they came. Everything here is public and stays public. Take screenshots of `pnpm demo` only.

Found a security hole? Do not open an issue: see [`SECURITY.md`](SECURITY.md).

Be kind to each other: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).

## Run it

You need [Git](https://git-scm.com), Node of exactly the version in [`.node-version`](.node-version), and pnpm 10 or newer (`npm install -g pnpm`). With [fnm](https://github.com/Schniz/fnm) for Node:

```sh
git clone https://github.com/jokly/stackwatch.git
cd stackwatch
fnm install && fnm use
pnpm install
pnpm demo
```

If `pnpm install` ends with a list of packages awaiting approval, leave it: they work without it.

Open http://localhost:5180: the whole app with a made-up portfolio. It needs no keys and no account, and makes no network requests. Change the code and the page follows; what you typed into the app is gone when you stop it.

`pnpm dev` is the app with an empty database and your own keys, if you have set them up ([`docs/install.md`](docs/install.md#the-keys)). It works without keys too: http://localhost:5173/design shows every component of the dashboard with made-up data.

## How it works

Once an hour, or when you press "Refresh", the Worker asks the sources and stores what they say. The dashboard and Claude Code read only what is stored; only the chart of a coin's price is asked for when it is opened.

```
 every hour, "Refresh"
          │
          ▼
 sources ───► use-cases ───► D1, the database
 Bybit        │     ▲        │
 Zerion       ▼     └────────┘
 DefiLlama   core
 Ethereum    the rules and the arithmetic

 D1 ───► use-cases + core ───► http ───► the dashboard
                          └──► mcp  ───► Claude Code
```

| Where | What |
|---|---|
| `packages/core` | the rules and calculations: pure functions, a folder per topic |
| `apps/worker/src/sources` | a folder per source: asks it and translates its answer into our types |
| `apps/worker/src/use-cases` | what the app can do: take a snapshot, list the trades |
| `apps/worker/src/db` | reads and writes D1 |
| `apps/worker/src/http`, `apps/worker/src/mcp` | the two ways in: the API of the dashboard, the tools of Claude Code |
| `packages/contract` | the shapes of the API, shared by the Worker and the dashboard |
| `packages/web` | the dashboard: it shows numbers and calculates none |
| `apps/worker/demo` | the made-up portfolio of `pnpm demo` |
| `e2e` | tests of the whole app in a browser |

To see it all in one feature, follow the trades: [`sources/bybit/bybit.ts`](apps/worker/src/sources/bybit/bybit.ts) brings them, [`use-cases/history.ts`](apps/worker/src/use-cases/history.ts) has them stored, [`core/trades/cost.ts`](packages/core/src/trades/cost.ts) counts the average price, [`http/trades.ts`](apps/worker/src/http/trades.ts) gives them to the [screen](packages/web/src/screens/trades/TradesScreen.tsx).

## What do you want to change?

Each recipe lists every file to touch.

| To add | Recipe | Look at |
|---|---|---|
| an exchange | [A new exchange](docs/agents/backend.md#a-new-exchange) | [`sources/bybit`](apps/worker/src/sources/bybit) |
| a chain | [A new chain](docs/agents/backend.md#a-new-chain) | [`core/assets/chain.ts`](packages/core/src/assets/chain.ts) |
| a source of wallets in place of Zerion | [Another source of wallets](docs/agents/backend.md#another-source-of-wallets) | [`sources/zerion`](apps/worker/src/sources/zerion) |
| a token that earns by itself, like sUSDS | [A new deposit token](docs/agents/backend.md#a-new-deposit-token) | [`core/deposits/deposit.ts`](packages/core/src/deposits/deposit.ts) |
| a number or a calculation | [A new feature](docs/agents/backend.md#a-new-feature) | the trades, above |
| a screen, or a part of one | [Frontend](docs/agents/frontend.md), [Design system](docs/agents/design.md) | [`screens/settings`](packages/web/src/screens/settings) |

The rules of the code are in [`CLAUDE.md`](CLAUDE.md), and in more detail in [`docs/agents`](docs/agents). They are written for coding agents and hold for people too. They are dense: read the part about what you touch.

**Open an issue first** for a new exchange, chain, screen, dependency or database migration, so that you do not write what will not be taken. Send a fix or a better text right away.

## Check it

While you work, run the test of the file you change:

```sh
pnpm exec vitest run packages/core/src/trades/cost.test.ts
```

When you are done:

```sh
pnpm verify
```

It checks the format, types and lint, runs the tests your change reaches and, when the app's code changed, builds it and tests it in a browser. A step that fails prints its output, and `.verify/<step>.log` has all of it. `pnpm verify --all` runs every test. `pnpm fmt` repairs the format.

- The first run of the browser tests downloads a headless Chromium. On Linux it may lack system libraries: `pnpm --filter @stackwatch/e2e exec playwright install-deps chromium` installs them.
- `pnpm install` sets up a Git hook that runs the same on each commit, without the browser tests. Do not skip it with `--no-verify`.
- `pnpm verify` is a Bash script. On Windows, work in WSL; nobody has tried it there yet.

Changed behaviour comes with a test that fails without the change. How tests are written here: [`docs/agents/tests.md`](docs/agents/tests.md).

## Send it

1. Fork the repository on GitHub, make a branch from `main` and push it to your fork.
2. Keep to one topic. Name each commit and the pull request by [Conventional Commits](https://www.conventionalcommits.org), in English: `fix(web): …`, `feat(worker): …`.
3. Open a pull request and fill in its short form. GitHub then runs `pnpm verify --all` on Linux and looks for keys in every commit; it may wait for a maintainer to approve the run.

**A new exchange** may be one nobody else here has an account at. Try it on your own account, with a key that can only read, and say so in the pull request. Add a test on answers with everything real replaced. `README.md` then says that only its author has tried it.

**Code written with an AI agent** is welcome on the same terms. You have read it, you have run it, and you answer for it yourself. Say in the pull request which AI helped.

**License.** What you send is licensed under [AGPL-3.0](LICENSE), as the rest of the project. There is nothing to sign.
