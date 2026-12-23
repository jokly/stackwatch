# Cloudflare

Everything here is in `apps/worker`: run the commands there. The config is `cloudflare.config.ts`, the CLI is `cf` (`pnpm exec cf`). There is no wrangler: `@cloudflare/vite-plugin` 2 does not read `wrangler.jsonc`, and wrangler cannot deploy its build. Most examples on the web are for wrangler; look a command up with `pnpm exec cf cli search "<task>"` and a question with `pnpm exec cf docs search "<question>"` (no names, addresses or IDs in either).

## Config

- `Env` is inferred from the config. `cf workers types` writes it with the runtime types to `.cloudflare/types` (not in git); `pnpm typecheck` runs it first.
- The Worker runs only for `assets.runWorkerFirst`. Any other path, an unknown one too, answers with the dashboard's `index.html`: a new path of the Worker (`/mcp`) goes into that list.
- No long `Cache-Control` for `/assets/*`: a file that is gone (an old tab after a deploy) answers with `index.html` and 200, and the browser would keep that page under the script's address. No Bypass of Access for it either: `/assets/trades` is a screen of the dashboard, next to the files of the build.
- `compatibilityDate` is not newer than the workerd that comes with `cf`.

## Cron and Bybit's country block

Bybit answers 403 to requests from the USA, and a cron runs in any data centre. Measured in December 2026: 33 of 50 plain crons were refused.

- `placement.region` holds only for `fetch`, so the cron calls its own Worker: `exports.default.fetch` with `POST /api/sync`, the same request as the dashboard's. Work that asks Bybit goes there, not into `scheduled`. It sends `Origin` as a browser does: the API takes a change only from its own site (`csrf` in `src/http/app.ts`), because Access lets a signed-in browser in whatever page sends the request.
- A sync is several calls, each with its own 50 requests and 10 ms of CPU: `POST /api/sync` takes the snapshot and answers how many exchanges there are, then `POST /api/sync/history?exchange=<0, 1…>` takes what is new in the histories of one. The dashboard's "Refresh" makes the same calls. The cron itself may send 50 requests: up to 4 for the snapshot, 4 for each exchange and 20 for the count.
- After them the cron calls `POST /api/snapshots/count`, a new call each time: each has its own 10 ms of CPU.
- Placed in Singapore, 11 of 181 calls were still refused. A repeat within the same call never helped (0 of 16), a new call did (14 of 16): `/api/sync` answers 503, with no snapshot taken, and the cron calls again. The fourth call is `?final=true`: it takes a snapshot with what was refused carried over. A call for a history is repeated the same way, and its last one writes the refusal down. How many calls is in `packages/contract/src/sync.ts`.
- Seen in production in December 2026, with a key and static assets in the same Worker: the first 12 syncs all went through.

## Database

- Change `src/db/schema.ts`, then `pnpm db:generate --name <what>`, and commit the SQL with `migrations/meta`. An applied migration is never edited: add a new one.
- `cf` knows an applied migration by the name of its file alone. Renamed, it would run again; a new one with a name the database has had is skipped, with no error. So `0000_init.sql` keeps its name, and no name is used twice, also not one of a migration that is gone.
- `drizzle-kit` does not know the triggers: they are written by hand, at the end of `0000_init.sql`.
- `pnpm dev` applies new migrations to the local database first. It lives in `.cloudflare/state`, one per worktree.
- `pnpm demo` has a database of its own, in memory: `vite.config.ts` puts `demo/index.ts` in place of the Worker, only for the dev server in the mode `demo`. It applies the migrations and lives through fourteen months by the app's own syncs, with a made-up exchange, wallet and prices (`demo/portfolio.ts`: what the person did, by days). There is no cron in it: each request first makes the syncs due since the last snapshot and counts the charts. It does not open `.dev.vars`, and its `fetch` lets nothing out. The pictures of `README.md` are of it: 1280×830, a phone 390×800, both at 2×, webp without metadata; take them all again at once. `stackwatch.webp`, the animation at the top, is of the demo too, made once with Remotion outside the repository: its sources are not kept.
- `cf d1 migrations apply` takes a database ID, not a name. The local ID is fixed, in `cloudflare.config.ts` and `apps/worker/package.json`; the real one differs per instance and is not committed.
- At most 50 queries per call and 100 parameters per query on the free plan; `db.batch()` counts as one.
- D1 counts the rows a query reads, not the ones it gives: 5 million a day, and an open dashboard asks every 5 minutes. A query over the snapshots goes by an index; check `meta.rows_read` on a year of them, about 8800 rows. No index goes by the protocol of a position, so when a deposit began is looked for by the last snapshots of the days, then within the day (`beginnings` in `db/deposits.ts`): one that was opened and closed within a day (UTC) is not found. Measured on 5 years of snapshots and 12 deposits: 4500 rows for the overview, 124,000 for "Stables" over "All". "Overview" shows the income of "All" too, so the dashboard asks for "All" at most once an hour and on "Refresh", not every 5 minutes: a tab left open a day would read 36 million rows. "Performance" over "All" reads 14,200 on the same history with 2000 trades and 1800 payouts (1W: 2300, 3M: 4600), and is asked for as seldom.

## Secrets

- Local: `.dev.vars`, one `NAME=value` per line. A secret the Worker needs is declared in `cloudflare.config.ts` (`bindings.secret()`) and named, with no value, in `.dev.vars.example`.
- Deployed: `cf workers secrets update`, run by the owner of the instance. Never ask for a key in the chat or print one.
- `BYBIT_API_BASE` in the file of `--secrets-file` goes up as a secret, though the config declares it as text. `cf` does so, but its `--help` promises to send only declared keys: check with `cf deploy --dry-run` after an update of `cf`. `pnpm dev` takes only secrets from `.dev.vars`, so `vite.config.ts` puts this one in itself.
- The keys of the exchanges and `ZERION_API_KEY` are optional, and a declared secret is not: a deploy without it stops. So the config declares them only for `pnpm dev`, which gives the Worker no undeclared name, and a deploy gets them from the file of `--secrets-file`, or keeps the ones that are there. An empty line in that file is sent too, and replaces the key with nothing: so these lines are comments in `.dev.vars.example`. An exchange without its keys is not there at all, with no line in "Settings" and no error; only one of the two of Bybit is an error in the status. Without Zerion's no wallet can be added. The snapshots are `ok` either way.
- Bybit's key only reads. It needs the right to Earn too: without it what is in Earn is missing, the snapshots are `partial` and `/api/status` says why.
- `MCP_TOKEN` is all that closes `/mcp`, which Access lets through: 32 random bytes, `openssl rand -hex 32`. Without it `/mcp` answers 401 to everybody, and `pnpm dev` starts with a warning. To change it, set the secret and add the server to Claude Code again, after `claude mcp remove --scope user stackwatch`: `claude mcp add --transport http --scope user stackwatch https://<worker>/mcp --header "Authorization: Bearer <token>"`.

## Deploy

By hand, from `main`, when the owner asks. There is no script yet.

A new instance, from nothing: `docs/install.md`, "Deploy". `cf deploy` binds the database by its name and creates one that is not there, but empty: create and migrate it first.

1. `pnpm exec cf auth whoami`: the account of this instance, not another login.
2. New migrations first: `CI=1 pnpm exec cf d1 migrations apply <database ID>` (`cf d1 list` tells the ID).
3. `pnpm exec cf deploy --message "<commit>"`. The secrets that are there stay. A new one the config declares has to come with it: `--secrets-file <file>`; a Worker that is not there yet needs all of them this way. An instance on a regional site of Bybit always deploys with `--secrets-file .dev.vars`: `BYBIT_API_BASE` is in that file, and a deploy without it puts back bybit.com from the config.
4. Without a login `/` and `/api/status` still answer 302 to the login page, and `/mcp` without a token 401.

Cloudflare Access closes the whole Worker, by the application for its host: one policy, the owner's email. Create it before the first deploy, so that the Worker is never open. Its session lasts 1 month (the default is 24 hours): the dashboard is an app on a phone. A second application, for `<host>/mcp`, has a Bypass policy for everyone: `MCP_TOKEN` closes that path. A third, for `<host>/public`, has one too: the files of `apps/worker/public/public` (the icons) are open to everyone, because an iPhone takes the home screen icon without the login's cookie and without it draws a letter. Put nothing private there. `previewUrls` stays `false`: Access closes only this one host, a preview would be open at another.

Logs: `pnpm exec cf o11y telemetry query`, or `cf observability tail --worker stackwatch` for live ones, with the CPU time of each call.

## The app on a phone

`apps/worker/public` holds the manifest, and its folder `public` the icons: the dashboard is installed from the browser's menu. There is no service worker, on purpose: it would show an old version after a deploy and keep amounts on the phone.

- The icons are drawn in `apps/worker/assets/icon.svg`. After a change export it again to the three PNG files in `apps/worker/public/public`, with square corners: the phone rounds them. The dial stays inside the middle 80%, Android may cut the rest. `docs/images/logo.svg` of `README.md` is the same drawing with round corners.
- The splash in `apps/worker/index.html` shows until the script is there and draws the dial of the icon itself: change both together. The iPhone's startup image is a picture of it, `public/startup-iphone-17.png`, for an upright screen of 402×874 at 3× (iPhone 17, also the 17 Pro and 16 Pro) only; draw it again after a change: `pnpm --filter @stackwatch/e2e exec node startup-image.ts`. A phone takes it when the app is added to the home screen: add it again to see a new one.
- A static file that is missing answers with `index.html` and 200. `e2e/tests/install.spec.ts` loads the manifest and every icon.
- Checked on an iPhone 17 on 2026-12-18: the home screen icon, the startup image and the splash, the status bar. Not checked yet: the login inside the installed app when the session is over.
- The installed app has no address bar and no reload button: a screen has to offer the login itself when the session is over.
