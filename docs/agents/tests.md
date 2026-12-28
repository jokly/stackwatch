# Tests

`pnpm test` runs a Vitest project per package; a test is next to the file it checks:

| Where | Runs in |
|---|---|
| `packages/core`, `scripts` | Node |
| `packages/web` | happy-dom, with Testing Library |
| `apps/worker` | workerd, with a real D1: empty before each test, the real migrations applied |
| `e2e` (`pnpm test:e2e`) | a headless browser on the production build, with a D1 of its own, empty and migrated before each test |

## What is checked where

- Calculations (average price, PnL, yield): unit tests in `packages/core`, with numbers worked out by hand. A silent mistake costs most here.
- The API: requests to the Worker itself (`exports.default.fetch`), with rows in D1. `api("POST", "trades", body)` of `apps/worker/test/api.ts` sends one as the dashboard does.
- Sources (Bybit, Zerion): recorded answers, with keys, addresses and real amounts taken out. `bybitAnswers` (`apps/worker/test/bybit/fake.ts`) gives them by the kind of request, `zerionAnswers` (`test/zerion/fake.ts`) by the address of the wallet; the Ethereum node that tells the rate of sUSDS is the `ethereum` of `bybitAnswers`; in e2e the `sources` fixture, by the path. What holds for any exchange is tested with a made-up one: `fakeExchange` and `apiWith` (`test/exchange/fake.ts`), and for any source of wallets, `fakeWallets` and `apiReading` (`test/wallets/fake.ts`).
- Screens: what the user sees, found by role and name.
- A path through the whole app (the dashboard, the API, the database, the config of the Worker): e2e, one scenario per path that must keep working. Not every state of a screen: that is a test in `packages/web`.

## Rules

- Changed behaviour comes with a test.
- A new test is accepted only if it fails without the change it covers: check by reverting the change.
- Expectations are hardcoded, not computed by the app's code.
- A test calls real code with as few fakes as possible, at the one cheapest layer that owns the behaviour. One invariant beats many examples; a one-line fix gets about one case.
- A weak test you touch is deleted, not patched.
- A test does not reach the network. A request out of the Worker answers 500 with "a request to <host>", also in e2e (its requests go through `fetch` in `e2e/tests/stackwatch.ts`); in `packages/web` `fetch` is rejected: a test that needs an answer stubs it.
- A screen is opened by its address: `open("/assets/trades", { trades: … })` of `packages/web/test/open.tsx`. `"POST trades"` there is a function that answers what was sent.
- A test does not wait on real time: fake clocks.
- No retries: a test that passes only sometimes is a bug.

## What `scripts/verify` picks

- `vitest related` on the changed files, so tests that import them. A recorded answer is a JSON file the test imports, not one it reads from the disk. The Worker's tests call it through the runtime, which the import graph does not show: a change in `apps/worker` or in any package but `packages/web` runs all of them.
- The whole suite: a deleted or renamed file, a `package.json`, the lock, a tsconfig or Vitest config, a package's test helpers.
- The build and e2e: a change in `apps`, `packages` or `e2e`, but not in unit tests or docs.
- A new package the Worker does not import goes into `not_worker` in the script, next to `packages/web`.

## Anti-patterns

Tests that:

- reimplement the app's logic or use it as the oracle (`expect(out).toBe(buildX(input))`);
- assemble pieces of the app instead of calling the real entry point;
- assert nothing: `expect(true)`, a lone `toBeDefined()`, `toThrow()` without a message;
- check only fake calls, values the fake itself returned, or data the test built;
- promise what the setup never does: fields nobody reads, `it.each` over sizes that change nothing;
- use a Cartesian `it.each`, or branch inside a parameterized test, instead of one case per behaviour;
- copy lists, manifests, UI strings or counts;
- pin constants, defaults, versions or schema values;
- test a library (zod, Hono, Drizzle, TanStack Query);
- count internal work or measure time;
- reach into private state, or need exports, wrappers or code paths that exist only for tests.

Fakes that implement the behaviour under test themselves, or contradict the real source of the data, count too.
