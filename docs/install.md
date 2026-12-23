# Install stackwatch

From nothing to a dashboard of your own, on your computer and then on Cloudflare. Do the steps in this order. Only want to look? `pnpm demo` needs none of this: [Try it](../README.md#try-it).

1. [What you need](#what-you-need)
2. [The keys](#the-keys)
3. [Run it on your machine](#run-it-on-your-machine)
4. [Deploy](#deploy)
5. [On a phone](#on-a-phone) and [in Claude Code](#in-claude-code)

Rather not type it all? [An AI agent](#with-an-ai-agent) can do these steps with you.

Later: [update](#update), [change a key](#change-a-key), [disconnect an exchange](#disconnect-an-exchange).

## With an AI agent

An agent that runs commands on your computer, such as Claude Code, can go through this page for you. The accounts, the payment method, the keys and the logins stay yours. Give it this:

```text
Install stackwatch for me from https://github.com/jokly/stackwatch: clone it, do "Try it" of README.md without the demo, then follow docs/install.md from "What you need", step by step and in its order.

- First ask what I want to connect: Bybit, wallets, both or neither.
- Never ask for a key in this chat, and never open or print apps/worker/.dev.vars. Make it with the commands of the guide, tell me which lines to fill in, and wait.
- Accounts, payments, keys and logins are mine: tell me what to open, and wait.
- Before you create anything in Cloudflare, show me the account you are logged in to, and wait for my yes.
- Do not deploy until all three Access applications are there and I have looked at them.
- Right after the deploy do the check of step 6. If the address is not closed, take the Worker down at once, as that step says, and tell me.
- If a command fails or answers something the guide does not expect, stop and show me. Do not look for a way around.
```

Read what it is about to run, as you would with any agent: it works in your Cloudflare account.

## What you need

- **A Cloudflare account.** The free plan is enough ([with a caveat](../README.md#limits)). Cloudflare asks for a payment method to turn on Zero Trust, the free plan of it too.
- **For Bybit**, an account there. Without one the wallets and the records by hand work; the trades are only the ones you add.
- **For wallets**, an API key of [Zerion](https://zerion.io): the free plan is enough. Without it the rest works.
- **The code, Node and pnpm**: do [Try it](../README.md#try-it), with or without `pnpm demo` (stop it with Ctrl+C), and stay in the folder `stackwatch`.

The commands are for the terminal of macOS or Linux. On Windows use WSL; nobody has tried it there yet.

## The keys

They go into a file that stays on your machine, git ignores it:

```sh
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
perl -pi -e "s/^MCP_TOKEN=.*/MCP_TOKEN=$(openssl rand -hex 32)/" apps/worker/.dev.vars
```

The second command writes a random `MCP_TOKEN`, the password of the MCP server.

### For Bybit

Skip this if you have no account there: you can come back later. Create an API key on Bybit's website, in the profile menu under API:

- **System-generated**, **Read-Only**, with no IP restriction: a Worker has no fixed address.
- It has to read spot trades, the assets in your wallets and Earn. Without Earn the rest works, but what is in Earn is missing and every snapshot is marked as partial.
- A key with no IP restriction lives about 3 months. "Settings" shows the date and warns before it; [replace the key](#change-a-key) then.

Uncomment `BYBIT_API_KEY` and `BYBIT_API_SECRET` in the file and put the key there.

If your account is on a regional site of Bybit, not on bybit.com, uncomment `BYBIT_API_BASE` too and give it the address from [Bybit's list](https://bybit-exchange.github.io/docs/v5/guide), such as `https://api.bybit.id` for Indonesia. Only bybit.com has been tried. Of the EU site Bybit says that its API is open only to the apps of its partners, so a key of your own may not work there.

### For wallets

Skip this if you have none: you can come back later. Create a key on [dashboard.zerion.io](https://dashboard.zerion.io), then uncomment `ZERION_API_KEY` in the same file and put it there.

Zerion lets only a few free accounts work from one IP address, and a Worker shares its address with strangers. So write to api@zerion.io at once: say that you run a personal tracker on Cloudflare Workers and ask to lift the limit of organizations per IP address for your account. Until they do, "Settings" may say "Zerion refuses the address of Cloudflare"; the rest of the portfolio is not affected.

Then add the addresses in "Settings". Only the public address is needed: never enter a private key or a seed phrase, here or anywhere.

## Run it on your machine

```sh
pnpm dev
```

Open http://localhost:5173 and press "Take the first snapshot". With nothing connected there is none yet: it brings the prices, and then a wallet or a balance is added in "Settings". This is a quick check of the keys before the deploy; the local database has nothing to do with the deployed one, and nothing runs on a schedule here. Bybit refuses requests from the USA and mainland China, also for its public prices.

Stop it with Ctrl+C before you go on.

## Deploy

The order matters: the address is closed before anything answers at it. Every `cf` command (Cloudflare's CLI, installed with the project) runs in `apps/worker`:

```sh
cd apps/worker
```

**1. Log in.** Check that it is the account you want:

```sh
pnpm exec cf auth login
pnpm exec cf auth whoami
```

**2. Find out your address.** In the [Cloudflare dashboard](https://dash.cloudflare.com) open **Workers & Pages**: "Your subdomain" is there. A new account may have to choose one first. Run these lines with that subdomain and the email of your Cloudflare account in place of the `<…>`:

```sh
STACKWATCH_HOST="stackwatch.<your subdomain>.workers.dev"
STACKWATCH_EMAIL="<your email>"
echo "$STACKWATCH_HOST $STACKWATCH_EMAIL"
```

The last line has to print your address and your email: the next steps close and check exactly that address. Stay in this terminal, another one does not know them.

**3. Close the address with Cloudflare Access.** Open **Zero Trust** in the dashboard once and choose a team name and the free plan. Then create three applications:

- The first closes the whole address and lets only you in, for a month at a time.
- The second lets `/mcp` through without a login, because Claude Code cannot pass one: `MCP_TOKEN` closes that path.
- The third lets `/public` through without a login. The icons of the app are there, and an iPhone asks for them without your login: closed, it would draw a letter in place of the icon.

Everything under `/public` is open to anyone who knows the address. It holds only the pictures from [`apps/worker/public/public`](../apps/worker/public/public), the same for every instance. Never put anything of your own there.

```sh
pnpm exec cf zero-trust access applications create --body '{
  "name": "stackwatch", "type": "self_hosted", "domain": "'"$STACKWATCH_HOST"'", "session_duration": "720h",
  "policies": [{"name": "stackwatch owner", "decision": "allow", "include": [{"email": {"email": "'"$STACKWATCH_EMAIL"'"}}]}]
}'
pnpm exec cf zero-trust access applications create --body '{
  "name": "stackwatch MCP", "type": "self_hosted", "domain": "'"$STACKWATCH_HOST"'/mcp",
  "policies": [{"name": "stackwatch MCP", "decision": "bypass", "include": [{"everyone": {}}]}]
}'
pnpm exec cf zero-trust access applications create --body '{
  "name": "stackwatch icons", "type": "self_hosted", "domain": "'"$STACKWATCH_HOST"'/public",
  "policies": [{"name": "stackwatch icons", "decision": "bypass", "include": [{"everyone": {}}]}]
}'
```

Look at all three in **Zero Trust** > **Access controls** > **Applications** before you go on. A new team logs in with the Cloudflare account; an older one may have [another way](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/).

**4. Create the database** next to the Worker, which runs in Singapore, and its tables. The first command prints the ID (`uuid`) the second one takes:

```sh
pnpm exec cf d1 create --name stackwatch --primary-location-hint apac
pnpm exec cf d1 migrations apply <database ID>
```

The ID goes nowhere else: the Worker finds the database by its name. (With no database of that name the deploy would create one, but without tables.)

**5. Deploy**, with the keys:

```sh
pnpm exec cf deploy --secrets-file .dev.vars
```

**6. Check at once that it is closed**, and that only the pictures of the app are open:

```sh
curl -sSI "https://$STACKWATCH_HOST/" | grep -iE '^(HTTP|location)'
curl -sSI "https://$STACKWATCH_HOST/api/status" | grep -iE '^(HTTP|location)'
curl -sS -o /dev/null -w '%{http_code}\n' -X POST "https://$STACKWATCH_HOST/mcp"
curl -sS -o /dev/null -w '%{http_code}\n' "https://$STACKWATCH_HOST/public/apple-touch-icon.png"
```

Go on only if the first two answer 302 with a `location` at `…cloudflareaccess.com`, and the third one 401. The fourth has to be 200; a 302 there is no danger, only the third application is missing or wrong, and an iPhone will show a letter. If curl could not connect, the new address may not work yet: wait a minute and repeat. Any other answer of the first three means that it is not closed. Take the Worker down (the database stays), correct the applications and deploy again:

```sh
pnpm exec cf workers delete stackwatch
```

**7. Open the address**, log in and press "Take the first snapshot". From then on one comes every hour, at five minutes past. Bybit's trades of the last two years load ten weeks at a time, so average prices are complete after about 11 hours (longer with hundreds of trades), or as many presses of "Refresh". The interest of Earn, then the deposits to Bybit and the withdrawals, load after the trades and take longer. If something is wrong, "Settings" says what.

## On a phone

Open the address in the phone's browser, log in, then:

- iPhone, Safari: Share > Add to Home Screen.
- Android, Chrome: the menu > Add to Home screen > Install.

The app may ask you to log in once more when it first opens.

## In Claude Code

From the root of the repository, with your address in place of the `<…>`. The token is read from the file, so it does not stay in the history of the terminal:

```sh
claude mcp add --transport http --scope user stackwatch "https://<your address>/mcp" --header "Authorization: Bearer $(sed -n 's/^MCP_TOKEN=//p' apps/worker/.dev.vars)"
claude mcp list
```

The list has to say "Connected" next to stackwatch. Then ask: "What is my portfolio worth, and what is my PnL on BTC?"

## Update

Start in the root of the repository. An update may need a newer Node, so the second line takes the one it names. If the third one then says that there is no pnpm, run `npm install -g pnpm` and go on from there: each Node has its own.

```sh
git pull
fnm install && fnm use
pnpm install
cd apps/worker
pnpm exec cf d1 list
```

The list has the ID (`uuid`) of the database. New migrations go before the new code:

```sh
pnpm exec cf d1 migrations apply <database ID>
pnpm exec cf deploy --secrets-file .dev.vars
```

### Change a key

The same goes for a key you add later, Bybit's or Zerion's. Put the new value into `apps/worker/.dev.vars` and run the same `pnpm exec cf deploy --secrets-file .dev.vars` in `apps/worker`. A key with no value goes up empty and replaces the one that is there: comment such a line out. Always deploy with the file: `BYBIT_API_BASE` goes up with it, and without it the Worker is back on bybit.com. A new `MCP_TOKEN` is made by the same `perl` command as [the first one](#the-keys), in the root of the repository; after the deploy run `claude mcp remove --scope user stackwatch` and [add it again](#in-claude-code).

### Disconnect an exchange

Move or sell your coins there first, or keep the key, which only reads, for as long as they are there. Without it nobody tells of them: they leave the total, and "Earned" shows it as a loss, or as a gain for a coin that was below its price. If you have to take the key away earlier, write the coins down in "Settings" as balances by hand.

Comment the lines of its key out in `apps/worker/.dev.vars`, and delete the secrets in `apps/worker`: a deploy alone keeps the ones that are there. For Bybit:

```sh
pnpm exec cf workers secrets delete BYBIT_API_KEY --worker stackwatch
pnpm exec cf workers secrets delete BYBIT_API_SECRET --worker stackwatch
```

Its trades and interest stay, and still count in the average prices and the PnL. Connected again, it goes on from where it stopped, as far back as the exchange remembers: Bybit keeps the interest of Earn for three months and the trades for two years.
