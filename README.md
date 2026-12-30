<div align="center">

<img src="docs/images/logo.svg" alt="" width="88">

# stackwatch

A self-hosted tracker of your crypto portfolio, in USD.<br>
Bybit, EVM wallets and what you write down by hand, on one dashboard.

[![verify](https://github.com/jokly/stackwatch/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/jokly/stackwatch/actions/workflows/verify.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

[Try it](#try-it) · [Screens](#screens) · [Install](docs/install.md) · [Security](#security-and-your-data) · [Limits](#limits)

<img src="docs/images/stackwatch.webp" alt="A short tour of the app: the total and what was earned, a year of the portfolio next to BTC and ETH, the income and APY of stablecoins by month. It ends with: self-hosted, read-only" width="100%">

<sub>Every picture here is of the demo: the portfolio and all its amounts are made up.</sub>

</div>

stackwatch takes a snapshot of what you own every hour and shows what it is worth, what it has earned and where it is. It runs as one Cloudflare Worker with a D1 database, in your own account, on the free plan ([with a caveat](#limits)). One user per instance.

- **What you really earned.** Money you put in or take out is not counted as profit.
- **You next to the market.** The growth of your portfolio on one chart with BTC and ETH.
- **Stablecoins that work.** The income and APY of each deposit, on the exchange and in DeFi protocols.
- **Only reads.** It cannot trade or move money, and never asks for a private key or a seed phrase.
- **On your phone.** It installs from the browser like an app.
- **In Claude Code.** Ask about your portfolio in plain words: a [read-only MCP server](docs/install.md#in-claude-code) is built in.

## Try it

The demo is the whole app with a made-up portfolio. It needs no account and no keys, and makes no requests to the internet. You need [Git](https://git-scm.com), Node of the version in [`.node-version`](.node-version) and pnpm 10 or newer. With [fnm](https://github.com/Schniz/fnm) for Node (set up your shell as its page says):

```sh
git clone https://github.com/jokly/stackwatch.git
cd stackwatch
fnm install && fnm use
pnpm install
pnpm demo
```

Open http://localhost:5180. The first page takes a few seconds: the demo lives through more than a year of made-up history. What you change in it is gone when you stop it.

- No pnpm yet: `npm install -g pnpm`, after `fnm use`.
- `pnpm install` may end with a list of packages awaiting approval. Leave it: they work without it.

## What it connects

Each part is optional.

| Source | What it brings |
|---|---|
| Bybit | the Unified and Funding wallets, Earn and its interest, spot trades, deposits and withdrawals |
| Wallets on Ethereum and Base | coins, deposits in DeFi protocols, loans and rewards, by the public address, as [Zerion](https://zerion.io) tells them |
| Written down by hand | balances kept elsewhere, trades, rewards, transfers of deposits, money in a bank or in cash |

What is in a wallet has Zerion's prices. All the rest has Bybit's public ones, which need no account; a coin on Bybit that has no price there gets one from [DefiLlama](https://defillama.com). The chart of a coin's price comes from the same two. The income of sUSDS is counted by the rate its contract tells, asked of a public Ethereum node ([dRPC](https://drpc.org)), which needs no key.

## Screens

| Screen | Shows |
|---|---|
| Overview | the total; what you have earned over 24 hours, 7 and 30 days, and which assets brought it; the PnL of your coins; the income of your stablecoins; charts of the value, the PnL and the performance next to BTC and ETH; the allocation by kind, asset and place |
| Assets | quantity, price, value, average buy price and PnL of each coin; a card of each one with a chart of its price and your buys and sells on it, where it is (in a wallet, with the chain and a link to the contract), its trades and its moves; all the trades on a tab of their own |
| Stables | stablecoins in deposits and idle, the income by day, week or month, the APY of each deposit, the chain and the contract of one in a wallet, what was put in and taken out |
| Capital | crypto together with the money you keep elsewhere, written down once a month: how much the coins and the deposits have brought, and how much you saved |
| Settings | how the last sync went, when the API key expires, your wallets, the balances you write down by hand |

The eye at the top hides the amounts and quantities on that device, for when others can see the screen. Prices and percents stay, and so does a form you open to change an amount.

<p align="center">
  <img src="docs/images/overview.webp" alt="The overview: the total, what was earned over 24 hours, 7 and 30 days, the PnL, and a year of the portfolio next to BTC and ETH" width="100%">
  <img src="docs/images/assets.webp" alt="Assets: a table of the coins with their value, average price and PnL" width="410">
  <img src="docs/images/coin.webp" alt="The card of ETH: its value, average prices and PnL, where it is and its trades" width="410">
  <img src="docs/images/stables.webp" alt="Stables: the income and APY over a year, a bar for each month" width="410">
  <img src="docs/images/capital.webp" alt="Capital: a record for each month with what the coins, the stablecoins and savings have brought" width="410">
</p>
<p align="center">
  <img src="docs/images/overview-phone.webp" alt="The overview on a phone" width="32%">
  <img src="docs/images/stables-phone.webp" alt="Stables on a phone" width="32%">
  <img src="docs/images/capital-phone.webp" alt="Capital on a phone" width="32%">
</p>

## Install

It takes a Cloudflare account and, for what you want to connect, a read-only key of Bybit or a free key of Zerion. The free plan of Cloudflare is enough, but it asks for a payment method. In short:

1. Put the keys into a file on your machine and check them there.
2. Close your future address with Cloudflare Access, so that only you can open it.
3. Create the database, deploy, and check that the address is closed.

**[The installation, step by step](docs/install.md)**. The order matters. It also tells how to put the app on a phone, connect Claude Code, update and change a key.

Prefer to have it done? [Give the steps to an AI agent](docs/install.md#with-an-ai-agent): the accounts, the keys and the logins stay with you.

## How it works

```mermaid
flowchart TB
  sources["Bybit · Zerion · DefiLlama · Ethereum node"] -->|"only read"| worker["Your Worker on Cloudflare<br>a snapshot every hour"]
  worker <--> db[("Your D1 database")]
  worker --> access{{"Cloudflare Access<br>your login"}} --> dashboard["Dashboard<br>computer, phone"]
  worker --> token{{"MCP_TOKEN<br>a password"}} --> claude["Claude Code"]
```

The Worker asks the sources once an hour, or when you press "Refresh", and stores what they say. The dashboard and Claude Code see only what is stored, but for the chart of a coin's price: the Worker asks for it while you have the coin open. How the code is laid out: [`CONTRIBUTING.md`](CONTRIBUTING.md#how-it-works).

## Security and your data

- **It only reads.** The API key of the exchange is one that can only read; "Settings" warns if yours can do more. Of a wallet it takes only the public address.
- **Your data is in your account.** The history is in your D1 database, the keys are in the secrets of your Worker. There is no server of ours and no analytics.
- **What the sources learn.** Zerion gets the addresses of your wallets. DefiLlama gets the contracts of the coins it is asked to price, with no amounts. When you open a coin, Bybit gets its name, or DefiLlama its contract, for the chart of the price. The Ethereum node (dRPC) gets the contract of sUSDS, only while you hold it, with no address or amount of yours. If you connect Claude Code, what it asks for goes to Anthropic.
- **The login is Cloudflare Access.** The app has no login of its own: whoever Access lets in sees everything. That is why the installation closes the address before the first deploy, and checks it after.
- **Two paths are open without that login.** `/mcp` is closed by a token of its own. `/public` is open to everyone and holds only the pictures of the app: its icons and the one an iPhone shows while it opens.

Found a hole? Report it in private: [`SECURITY.md`](SECURITY.md).

## Limits

- **CPU time.** The free plan of Workers gives a call 10 ms. A call of a sync takes about 30–210 ms in practice. Cloudflare has not stopped one so far, but that is one instance in December 2026, not a guarantee: its [documentation](https://developers.cloudflare.com/workers/platform/limits/#cpu-time) says that a call over the limit is stopped. Workers Paid lifts the limit; deploy once more after you switch to it.
- **Cron.** The free plan has 5 cron triggers per account; stackwatch takes one.
- **History.** Bybit gives the trades of the last two years, and the chart begins with your first snapshot.
- **What counts as a trade.** Spot, for USDT or USDC. Bybit Convert and coins that were sent to you are not imported: the balance is right, the average price does not know of them, and "Assets" warns about the difference. You can add such a purchase by hand.
- **Wallets.** Ethereum and Base, ten addresses at most. A token nobody has verified is shown with its contract, like `USDC (0x1234…abcd)`, and is not counted as a stablecoin; one that has no price either is left out. What a wallet has on top of your trades has no known cost: it is in the value, not in the PnL.
- **Records by hand** are only of coins that Bybit trades for USDT: the prices come from there.
- **One user.** There are no accounts inside.

## Contributing

Fixes, new exchanges and better words are welcome: [`CONTRIBUTING.md`](CONTRIBUTING.md). Never send real addresses, amounts or keys: everything there is public.

## License

[AGPL-3.0](LICENSE). The price chart is drawn by [Lightweight Charts](https://github.com/tradingview/lightweight-charts) of TradingView: [`NOTICE`](NOTICE).
