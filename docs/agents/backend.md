# Backend

Four layers. Imports point inward, to the domain; `.oxlintrc.json` holds the borders.

| Layer | Where | What | Must not |
|---|---|---|---|
| Domain | `packages/core` | types, rules and calculations: pure functions, no `async` | do I/O, read the clock, know the API's shapes |
| Use cases | `apps/worker/src/use-cases` | what the service can do; names what it needs (its ports) as types | import the database, sources, Hono, MCP or `contract` |
| Outputs | `src/db`, `src/sources` | fill the ports: D1 through Drizzle, Bybit, Zerion, an Ethereum node | hold rules; know who asks |
| Inputs | `src/http`, `src/mcp`, the cron in `src/index.ts` | parse the request, call one use case, shape the answer | touch the database or a source; calculate |

`src/services.ts` joins them, the one place that knows everything: plain functions, no container. It only joins: an error there would miss the API's `{ error }` answer. `packages/contract` holds the shapes of the API, shared with the dashboard.

A folder is a layer, a file in it is an area, with the same name in every layer: `http/trades.ts` → `use-cases/trades.ts` → `db/trades.ts`. A source is a folder of `sources`, named for it, with the parts only it needs and a test next to its file: `sources/bybit/` holds `bybit.ts`, the exchange, `market.ts`, the prices everybody has, and their parts. The trades are the example to copy: `sources/bybit/bybit.ts` brings them, `use-cases/history.ts` has them stored, `core/trades/cost.ts` counts.

`packages/core` is one layer, so its folders are topics, one level deep, and a file in one is an area: `common` (`Decimal`, `Refusal`), `assets` (coins, tokens, prices), `sync` (the state of the sources and their keys), `trades`, `portfolio` (positions, snapshots and what they hold), `deposits` (stablecoin deposits: their transfers and income), `wallets`, `moves` (coins put on an exchange and taken off it, not the transfers of `deposits`), `capital` (records and what was earned), `charts` (periods, bars and lines over the snapshots). A new file goes into the topic of what it counts, its test next to it; a new folder only for a topic none of these is. Inside the core an import is relative (`../common/decimal.ts`), from any other package `@stackwatch/core/<folder>/<file>`.

## A new feature

1. The rule or the calculation goes into `packages/core`, with a unit test on numbers worked out by hand.
2. The use case: a function in `use-cases/<area>.ts`. What it needs from outside is a method of that file's port, in domain types and only what is used (`TradeStore.list({ asset })`), not a general repository.
3. The port's method in `db/` or `sources/`: rows and answers become domain types here.
4. The input: a zod schema in `packages/contract`, a route in `http/`, a test through the Worker with a real D1.

A new way in (MCP, a bot) starts at step 4: it calls the use cases there are. If it needs a change below, the logic was in the wrong layer.

## A new exchange

One object, `Exchange` (`use-cases/exchange.ts`): its balances, and what else it can tell, each a method that may be missing. Nothing outside its folder knows its name.

1. `src/sources/<id>/<id>.ts`: a function of `env` that gives the `Exchange`, or null without its keys. The exchange's names of chains, its statuses and how far back it can be asked are translated there. Next to it a test on recorded answers (`test/<id>/`). `id` marks its rows for good, and is not `manual`, `prices` or the ID of the source of the wallets (`zerion`); its Earn is the account `<id>-earn`.
2. `src/services.ts`: a line in `connected`.
3. `cloudflare.config.ts` and `.dev.vars.example`: the names of its secrets.
4. `docs/install.md`: where to get a key that only reads, and what it has to read. `README.md`: the exchange in "What it connects", and that only its author has tried it.

Nothing in `contract`, `web` or MCP. In the core only a line in `STABLES`, when the exchange has a dollar of its own, with a migration that has the stored sums counted again (in the rules below), or [a deposit token](#a-new-deposit-token).

- A history (`trades`, `moves`, a feed of `interest`) is a function of a cursor: a step from the oldest on, with the rows, the next cursor and whether there is more. The cursor is a text only the exchange reads; `syncedTo` is what everybody else knows of it. What comes late is asked for again by the exchange itself, by an overlap: a row that comes twice is not added twice.
- It throws a `SourceError`: `SourceBlocked` for a refusal by country (a new call is made), `SourceBusy` for "later" (an error only after three hours of it), `SourceRefused` for what it will not tell.

## A new chain

A wallet is read on every chain there is a record of. A chain that is not EVM is more than this: an address is `0x…` everywhere.

1. `core/assets/chain.ts`: a record in `chains`. Its ID is DefiLlama's name of the chain (`polygon`, `bsc`), its coin has the name exchanges give it. Each contract is checked on the chain, not taken from a list; a new dollar also goes into `STABLES`, with a migration that has the stored sums counted again (in the rules below).
2. `src/sources/zerion/zerion.ts`: what Zerion calls it, in `NAMES`; the types do not pass without it. Next to it a test on a recorded answer with the chain's own coin and a token with a contract, both in the positions and in a transaction: the coin has to come out with `contract: null`, the token with its address on this chain. Zerion lists the contracts by its own names of the chains, and only this test sees a wrong one.
3. `README.md`: the chain in "What it connects" and in "Limits".

No other migration, nothing in `contract`, `web` or MCP: they take the names from the records.

- The own coins of all the chains are kept from other tokens: a verified token `POL` on Ethereum is `POL (0x…)`, apart from the POL of Polygon, until its contract is in the record of Ethereum.
- A record is never renamed or deleted: the transfers found on the chain and the parts of the positions are kept with its ID.
- The history of a wallet that is connected already is not read again for a new chain, and a deposit is one on all chains: they are only in the `parts` of its position, not in what it is known by. So when the wallet has a deposit there of the same protocol and dollar as elsewhere, it looks like income once, and the person writes it down as a transfer by hand. Say so when the chain is released.

## A new deposit token

A dollar that earns by itself and comes as any coin of a wallet or an exchange, with no protocol: BYUSDT, sUSDS. A deposit a source gives with its `protocol` needs none of this.

1. `core/assets/asset.ts`: its name in `STABLES`. Only dollars are on "Stables".
2. `core/deposits/deposit.ts`: a line in `DEPOSIT_TOKENS`. `protocol` is what a person sees, and is for good, as the names of the protocols below. `shareOf` is the dollar it is a share of, when its quantity stays and its price grows (sUSDS: `USDS`), or null, when the price stays and the quantity grows (BYUSDT). `rate` of a share is its ERC-4626 contract on Ethereum, also when the token is held on another chain, with the digits after the point of the share and of its coin, both checked on the chain (`decimals()` of the contract and of its `asset()`). Null only without such a contract: its income is then as shaky as the market.
3. On a chain: its contract in the record of each chain it is on (`core/assets/chain.ts`), in lower case, checked there. Without it the token is only `sUSDS (0x…)`.
4. On an exchange that tells its interest: a feed in `interest` with the same `protocol` and `earn: false` (BYUSDT in `sources/bybit/bybit.ts`). Without a feed its income is compared between snapshots.
5. A migration that has the stored sums counted again (in the rules below): `pnpm db:generate --name <what> --custom` makes an empty one to write it in.
6. Tests: its growth in `core/deposits/growth.test.ts`; for a share on a chain, also a transfer in `core/wallets/walletTransfer.test.ts`.

- The transfers of a share are found in a wallet's history by the token itself. Of a token with `shareOf: null` they are not: a person writes them down.
- Old snapshots keep the name the token had in them: held before under another one, it is a deposit from the next snapshot on.

## Another source of wallets

One object, `WalletSource` (`use-cases/walletSource.ts`), in place of Zerion's. Nothing outside its folder knows its name.

1. `src/sources/<id>/<id>.ts`: a function of `env` that gives it, also without its key: `missing` then says what to set up, no method is called, and connected wallets are carried over. Next to it a test on recorded answers.
2. `src/services.ts`: the default of `walletSource`.
3. `cloudflare.config.ts` and `.dev.vars.example`: the name of its secret, and its test value in `vitest.config.ts` and `e2e/tests/stackwatch.ts`. `docs/install.md`: where to get it. `README.md`: its name, and what it learns of the user.
4. When Zerion's folder goes, the tests of the wallets and transfers and `e2e` that run on its recorded answers move to the new ones.

`tokens` is all it has to have. Without `transactions`, or a `receipt` of a deposit, the transfers are written down by a person. How it asks:

- Its methods throw a `SourceError` with a message for a person: what is wrong and where, never the key or the text of the answer.
- It keeps its own pace: all the wallets are asked for at once, and the limit of requests is its to know.

What it gives:

- Only chains there is a record of, by our IDs. Addresses and hashes are in lower case.
- The chain's own coin has `contract: null`, whatever the source sends for it (an empty text, an address of zeros). A contract it does not tell is `undefined`, and then `verified` is false.
- `verified` is the source's word that the token is what it is called: always true lets spam take the name of a coin, always false leaves every coin but the dollars with its address in the name.
- `receiptName` is what the share token calls itself, like the name of a vault, as the source tells it: the core cleans and cuts it.
- A debt has a quantity above zero. A price it does not know is null, never zero.
- No spam, and not the share token of a deposit as one more coin of the wallet: it would count twice.
- What moved in a transaction is given whole, also a token whose contract it does not tell (`undefined`): without it a deposit into an unknown token looks like a swap of dollars.
- The `kind` of a transaction is `deposit` or `withdraw` for a protocol, anything else is as it likes. A window with too much in it is null: a shorter one is asked for.
- The names of the protocols are for good: a deposit is known by its account, protocol and coin. On a database with a history another name closes every deposit and opens a new one: translate them to the names that are there.

## Rules

- Money and quantities are `Decimal` (`core/common/decimal.ts`, bignumber.js), never `number`: text in D1, text in JSON. A number from a source becomes one as it comes in; `decimal()` throws on anything but a plain number. Only what shows a number rounds it: the API gives every digit.
- Time is Unix milliseconds. The domain and the use cases get `now` as an argument.
- The dashboard shows numbers and does not calculate them: otherwise it and MCP would disagree.
- What the rules refuse is a `Refusal` (`core/common/refusal.ts`): every fault at once, by the name of the field. Each input shows it in its own form (HTTP 422 with `fields`, an MCP tool error). A shape that is wrong stops at the input's zod schema, `body(shape)` of `http/body.ts` (HTTP 400). Everything else is a 500.
- A source throws `SourceError` (`core/sync/source.ts`) with a message for the user, which `/api/status` shows: what is wrong and where, never a key, an amount or the source's own text (Bybit quotes the key in it).
- A trade is kept as the exchange gives it, by execution, and the average price and the PnL are counted by executions. A person sees orders: `ordersOf` (`core/trades/order.ts`) puts them together, also for MCP.
- Rows that only make sense together (the trades of a step and the cursor of their history) are one method of the port and one `db.batch()`.
- A snapshot is made of readings, one per account (`core/portfolio/snapshot.ts`): its positions, or null when the source did not answer, and then they are carried over. A new source of positions adds its readings in `use-cases/sync.ts`; a coin that comes without a value is priced by `positionsOf` (`core/portfolio/position.ts`). Manual balances are such a source, an account per place (`core/portfolio/manualBalance.ts`). A renamed place keeps its ID: find a place by its name (`placeOf`), never by an ID made from it.
- A wallet is an account, `evm:<address>`, read by the source of the wallets (Zerion) in the same sync. Each wallet fails by itself, and never takes an exchange with it. Disconnected, it gets `archived_at`: its snapshots stay, new ones are without it, and its deposits are in no income of a period that ends without it.
- A position of a wallet keeps what it is made of (`parts`: the chain, the quantity, the contract, the share token), one JSON column of `snapshot_positions`, null for an exchange, a manual balance and an old snapshot. It is only told, never counted by. What is not an address is left out where the parts are made (`core/wallets/wallet.ts`), so a link needs no other check. Only `latest` reads the column; any other query of positions takes `withoutParts` (`db/snapshots.ts`), for the CPU.
- A snapshot writes down its accounts, also the empty ones (`accounts`, `tellsOf` in `core/portfolio/snapshot.ts`): a wallet that was read and has nothing has closed its deposits, one that is not there was not read. Do not tell them apart by the positions.
- Whether a coin is compared with the trades is decided by the coin, not by the `partial` of the snapshot: every exchange has answered, its Earn too (`exchangesRead`), and nothing of the coin is `stale` (`core/portfolio/holding.ts`).
- A token on a chain is known by its contract, never by its symbol, which anybody can take (`assetOf`, `core/assets/token.ts`). A new dollar needs two lines: its name in `STABLES` and its contract in the record of the chain (`core/assets/chain.ts`), checked there.
- What a wallet has on top of the trades is neither a difference with them nor in the PnL: `countableQty` in `core/portfolio/holding.ts` is the one place of this rule.
- Zerion's `displayable: false` is a share token or spam and is in no total. The share token may also come as a coin of the wallet: `sources/zerion/zerion.ts` drops it by the `receipt` of the deposit.
- What earns interest is a deposit: a position of the type `deposit` with its `protocol`, or a token that is one by itself and comes as any coin of a wallet (`DEPOSIT_TOKENS` in `core/deposits/deposit.ts`).
- The income of a deposit comes one of two ways (`feedOf`, `core/deposits/payout.ts`). An exchange tells the interest: it is imported by feed, each a history of its own (`use-cases/history.ts`); Bybit's are asked for once a day, and while one feed is in its first load the next ones wait, for the CPU. An exchange that is disconnected keeps its past, and its deposits are in no income of a period that ends without it, as those of a wallet. Any other deposit is compared between two snapshots, less the `transfers` (`core/deposits/growth.ts`): in its coin, or a share (sUSDS) in dollars, by the `rate` of its contract with its coin at $1. Without a rate at one end both ends are by the market, for the two mixed would show their difference as income; so while some snapshots are without one, the bars may not add up to the income of the period. A share bought or sold off that rate has the difference in the income of its day: it is what the swap cost. Both give a `Yield`, of which `core/deposits/yield.ts` makes the income and the APY; less than 7 days give none.
- A transfer is written down by a person or found in a wallet's history (`core/wallets/walletTransfer.ts`), by the share token of its deposit: the `receipt` of the position, kept in `deposit_receipts` for when the deposit is gone, or the deposit token itself (sUSDS). `paidFor` tells the amount: a deposit is of the dollars less what came back in the same transaction (a swap on the way, the change), a withdrawal of all that left the deposit, also if spent at once (not told apart when it was swapped for another dollar first). When about nothing is left, or some dollars came back and another coin was paid too, the amount is not known. No protocol is named in the code. A found one is never deleted, or the next sync would find it again: it is not counted (`ignored_at`). A swap of one known dollar for another is neither, also when the source calls it a deposit (USDC for USDS in Sky): only when what came is within 5% of what went, less the change in the same coin, or a deposit that a reward comes with would pass for one. What looks like a transfer but is of no deposit known is `unmatched_transactions`, shown only once it is out of the day that is read again (`isSettled`), until the person dismisses it.
- The history of a wallet is looked through after the snapshot, for three wallets a sync, the one asked about longest ago first. It goes from a wallet's connection a week at a time, a day back each sync (`transferWindow`); a window with more than three pages is asked for in halves (`nextSpan`). The status of the source is written once, after it. Known and left so: a first load of three wallets of full pages may take more than 10 ms of CPU, only while it catches up; a transfer mined minutes before a snapshot whose positions the source does not show yet makes the earnings of the span ending with that snapshot wrong for an hour, as a late record by hand did.
- What the money has brought over a period, without what was put in or taken out, is `earnedBetween` (`core/capital/earned.ts`): the move of the total PnL of the coins and the income of the deposits (`core/deposits/income.ts`, the same as on "Stables", less than 7 days too). `earnedIn` (`use-cases/earned.ts`) counts it for any periods at once, for "Capital" and "Overview" alike: a second formula would disagree with it. 24 hours may have no day of an exchange's interest in them yet, and `isInterestLate` says so: to take the day before instead would be another number than on "Capital". A coin with a price at one end only makes it null: the gain it had would look lost. The way out for a delisted coin is a manual sale, which is taken also of a coin that is not in `coins` any more.
- A record of the capital (`core/capital/capital.ts`) keeps only a day, a time and the amounts a person wrote down: the rest is counted from the snapshots, the trades and the interest each time, in one pass for all the records. The day is of the person's calendar, so the request brings its midnights. Today's record is of the moment it was saved, and keeps it when the day is over: money moved later that day would count twice. An account with no amount is not written down, which is not a zero. What a wrong snapshot (`partial`, `old`) missed is counted in the next record, so `doubtsOf` marks that one too.
- The Earn of an exchange is an account of its own, `bybit-earn`: a key without the right to it leaves the balances as they are.
- A sync is a call for the snapshot (`use-cases/sync.ts`: all the exchanges at once, then the prices, the wallets) and a call for the histories of each exchange (`use-cases/history.ts`: the key, the trades, and once they are loaded the interest and the moves). An error of an exchange is told by its own line of the status, one of the prices by `prices`. An exchange that failed does not stop the others, nor does a bug in its code: in the snapshot that is its failure too (`attemptOf`), with only the place of it in the log. The same goes for the source of the wallets, also when the database does not take what it gave: the history of that wallet stays where it was and is asked for again in its turn. Known and left so: the cron and a "Refresh" at the same time may write a cursor of a history each, and the older one last. `syncedTo` then goes back until the next sync, which asks for that part again; no row is lost or added twice.
- A deposit to an exchange or a withdrawal from it is a move of one's own coin (`core/moves/move.ts`): history only, in no cost, PnL, `tradesQty` or earnings. A coin that came from elsewhere gets its buy as a manual trade, as before. Bybit's history is loaded from March 2018, only once the trades are, two windows of 29 days a sync, then the last three days each sync and back to the oldest move on its way, up to 29 days (`moveWindow`, `sources/bybit/windows.ts`). A deposit not credited yet has no time: it is kept at the start of its window until it is. A row that cannot be read is left out and the status says so.
- A reward (Earn, Launchpool, an airdrop) is a trade of the side `reward`, bought at zero (`reward`, `core/trades/trade.ts`): it lowers the average price, and all it is worth is profit, in the PnL and the earnings of its day. A person writes one down, of a coin on Bybit's spot or in the latest snapshot. The interest an exchange pays in a coin, not a dollar, is one by itself: `oldestFirst` of the trades brings it from `payouts` (`withInterest`, `core/deposits/payout.ts`), and the "Trades" tab of "Assets" does not list it.
- Whether a coin can be written down is asked of the `coins` table, not of Bybit. A sync fills it once a day from the tickers it has asked for the prices (`market()`, one request per call).
- Everybody's prices are Bybit's public spot (`sources/bybit/market.ts`), with an account there or without. A coin of an exchange that is not on it is priced by DefiLlama (`use-cases/prices.ts`), by the contract the exchange tells of it (`contracts`), kept in `price_links` and asked again a day later when it tells none or refuses (`SourceRefused`), the next sync when it does not answer, up to three coins a sync. One request a snapshot for all of them. A price older than 30 days, or none, is zero (`marketPrice`, `core/assets/price.ts`); DefiLlama not answering, or knowing none of the coins asked of when one had a price above zero before, carries the prices of the exchanges' own positions before over, `stale`; an entry it cannot read, only its coin's; with nothing to carry the coin stays without a price, `stale`, so the snapshot is `partial`. A chain is a line in `CHAINS` of `sources/bybit/bybit.ts`, by DefiLlama's name. A coin written off by a sale has no unrealized PnL, whatever its price (`isLeft`, `core/trades/cost.ts`).
- The chart of a price (`use-cases/priceHistory.ts`, `core/charts/prices.ts`) is the one thing asked of the sources on reading, and nothing of it is stored. Bybit's candles first (`UnknownPair`: it has never had it; `retCode` 10001 alone is of any mistake in a request), then DefiLlama by a contract known already (`knownContract`). A failure of Bybit is an error (`SourceError`, HTTP 502), never a reason to ask DefiLlama. A coin that is not traded any more answers with nothing for the last days: the week candles tell its last one, and the period is up to it; a dollar taken off Bybit (DAI) is asked of DefiLlama, for it goes on elsewhere. `lastDay` tells its last day after a week without candles, for the line over the chart. At most three requests to Bybit, or two and one to DefiLlama. A name with a contract in it (`UP (0x…)`) is a stranger's: Bybit is not asked of it (`isNamedByContract`). DefiLlama gives 500 prices at most. The orders come with the prices, each at the last point before it.
- A loan is below zero in quantity and value, from the source to the API: positions add up as they are. A price nobody tells is null, never zero, but of a coin off Bybit's spot that no market trades: zero, so that its loss is in the PnL.
- A port is for the database, a source or the clock. No interface for a second implementation that does not exist, no classes for controllers, no events.
- CPU is 10 ms per call on the free plan: about 2000 trades through `Decimal` already take that. Before that, store the result of a calculation rather than speed up the arithmetic.
- The PnL and the shares of the kinds at each snapshot are such a result: the columns `pnl` and `kinds` of `snapshots` (`core/charts/sums.ts`), JSON with every digit, null until counted; `unpriced` names the coins that `pnl` is without. `POST /api/snapshots/count` counts 24 of them a call (500 trades × 24 took 2.6 ms in Node), the oldest first and none past the trades loaded; the cron calls it after the sync while it answers `more`, up to `COUNT_CALLS` times (`src/index.ts`), and "Refresh" once. A trade or an exchange's interest of the past makes them null again from its time, by triggers in the database (`migrations/0000_init.sql`): a new way to write a trade needs nothing more. Known and left so: a trade written between the reading and the writing of a count leaves those points wrong until the next trade of the past.
- Stored sums do not follow the code. A change to how the PnL or the kinds are counted (`core/trades/cost.ts`, `core/portfolio/pnl.ts`, `core/portfolio/holding.ts`, `core/portfolio/allocation.ts`, `core/charts/sums.ts`, `STABLES` in `core/assets/asset.ts`, or `DEPOSIT_TOKENS` in `core/deposits/deposit.ts`, but not its `rate`) ships with a migration that sets `snapshots.pnl` and `kinds` to null, so the cron counts them again.
- A chart of bars counts on reading (`core/charts/bucket.ts`: a day of 1W and 1M, a week of 3M, a month of 1Y and All, in UTC). The stablecoin income of a bar is `yieldsIn` between the last snapshot before it and its own last one, so the bars add up; 61 months took 3.3 ms in Node.
- The growth on "Performance" (`core/charts/performance.ts`) is what was earned, as `earnedBetween` counts it, by the money there was: a second formula would disagree with "Earned". A step is a day, a week when the history of the period is longer than 90 days, all multiplied. By a step: earned / (the value at its start + what was put in; what was taken out is not taken off). For the coins, not less was put in than the most bought over sold at any moment of the step: by the ends alone, $10,000 that went into a coin and out within a step would have earned by the $500 there was before. The portfolio counts by no less than its coins, unless there is a debt of `CRUMBS_USD` or more. Less than `CRUMBS_USD` is nothing to earn by. A step goes on over the snapshots, however many, where more coins are in `unpriced` than at its start, to the next one with the same coins there: the growth is counted once the price is back. When a snapshot that is without other coins or fewer comes first, or the price never comes back, it is a gap, never a zero, and the line goes on from the next snapshot. A coin that comes or goes without a trade moves the lines, as it moves "Earned".
- It is counted at each request, nothing is stored: a transfer or a trade written down late is in it at once. In Node, with 2000 trades: 4.4 ms for 3 months of days, 3.2 for a year of weeks, 11.5 for 5 years of them (9 with 500 trades). The coins come from the stored sums, only the dollars are read by position.
- A position of a share keeps the `rate` of then (`use-cases/rates.ts`), asked of a public Ethereum node (`sources/ethereum/ethereum.ts`) after the snapshot is made, one request for each token there is, with nothing but its contract. Only the income is counted by it (`growthYield`), never a value, a total or a share of the portfolio. A rate more than 5% off the market price in the same snapshot is refused as if the node had not answered (not compared with the rate before: one wrong rate would then refuse every right one); with no market price it is taken as told. While USDS itself is that far from a dollar, the rate stands still. When the node does not answer, it is the rate of the snapshot before: the snapshot is not `partial` for it, the error is told by `prices`, and what was earned in that hour comes with the next rate. No rate before either: null.
- A snapshot keeps the prices of BTC and ETH then, held or not (`btc_usd`, `eth_usd`): as an exchange values the coin in its own account, and only when it is not there, or is dust there, by the tickers, which are up to 0.14% higher. Nobody told it: null, never the one before, and the snapshot is not `partial` for it.

## MCP

`src/mcp` is an input like `src/http`: a tool calls one use case and picks the fields of its answer. `addTool` (`mcp/tool.ts`) is the only way to add one: it marks the tool as read-only, shows a `Refusal` to the model and hides any other error.

- The numbers are those of the API, with every digit: a test compares the two. Times are ISO text in UTC, for a model counts Unix milliseconds wrong.
- The description is all the model knows of a tool: what it gives, the units, what null, `stale` and `partial` mean. Change a field, change its description. Nothing in it promises what is not there yet.
- An answer that can grow has a limit and a `next`, to be sent back for the rest. Claude Code warns at about 10,000 tokens an answer: 50 trades are about 6,000.
- Try a change of a description in Claude Code itself, with a server of made-up data: `claude -p "…" --mcp-config <file> --strict-mcp-config`.
- The SDK takes about 0.5 ms of CPU a call and 148 KB of the bundle (gzip).

## Libraries to use when their task comes

Checked together in a trial; add one with the code that needs it.

| For | Take |
|---|---|
| Requests to Bybit and Zerion | `ky`: a timeout, one repeat after a 503 with `Retry-After` (`retry: { limit: 1 }`). Not `bybit-api` (axios, WebSocket) |
| `/mcp` | `createMcpHandler` of `@modelcontextprotocol/server`, behind our own check of the token (`mcp/app.ts`): `bearerAuth` of Hono answers 400, not 401, to a header it cannot read. Not `agents`: a wrapper over the same handler, tied to one exact SDK version |
