# Security

**Do not write about a vulnerability in a public issue or pull request.** Report it in private: [Report a vulnerability](https://github.com/jokly/stackwatch/security/advisories/new). Only the maintainer sees it.

Say what an attacker needs to begin with, what they get, and the steps to repeat it on the latest `main`. Use `pnpm demo` or made-up data: no real keys, addresses or amounts, not even here. A report found with an AI is fine once you have repeated it yourself.

One person runs this project, so there is no promised time for an answer and no bounty. Fixes go into `main` only: to get one, [update](docs/install.md#update) your instance.

## What counts

- Reading the portfolio or changing a record without the login of Cloudflare Access, or `/mcp` without its token, on an instance set up as [`docs/install.md`](docs/install.md) says.
- A key or a token that gets into a log, an answer of the API, the dashboard or the build.
- Data from outside, such as the name of a token somebody sent to a wallet, that runs as code in the dashboard.
- Another website that changes something through the browser of a signed-in owner.
- Any way to make stackwatch trade, move money or write to an exchange.

## What does not

- A wrong number, or a crash with no gain for an attacker: open an ordinary issue.
- What needs the owner's computer or their Cloudflare account in the first place.
- An instance that was deployed without closing its address.
- Holes in Cloudflare, Bybit, Zerion or a dependency: report them there, unless the way stackwatch uses it makes them worse.
