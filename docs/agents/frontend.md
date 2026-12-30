# Frontend

The dashboard shows what the API gives and calculates nothing. How it looks: `design.md`.

| Layer | Where in `packages/web/src` | What | Must not import |
|---|---|---|---|
| Addresses | `router.tsx` | the screens, the navigation, the filters in an address | |
| Screens | `screens/<screen>/` | a screen and its parts | another screen, `api/client.ts` |
| Requests | `api/<area>.ts` | a query or a mutation per request; `client.ts` sends it and checks the answer | `ui`, `screens` |
| Components | `ui/` | the design system: everything comes by props | `api`, `screens` |

`.oxlintrc.json` holds the borders. An area has the same name as in the Worker: `api/status.ts` ↔ `http/status.ts`. `screens/settings` is the example to copy.

What two screens need and what knows the API goes to `screens/shared/`. A screen with numbers takes three parts from `shared/Snapshot.tsx`: `SnapshotStatus` with its "Refresh" in the `PageHeader`, `SnapshotNotice` above the numbers, `NoSnapshot` in place of them. What knows only its props is a component of `ui/`. The charts and their parts are in `ui/charts/`, every other component right in `ui/`, with no other folder.

## Where state lives

| State | Where |
|---|---|
| What the server gave | TanStack Query only, never copied into `useState` or a store |
| A filter, a period, a sort worth keeping | the address: `validateSearch` of the route with a zod schema, `.catch()` for what a person typed wrong |
| A form's fields, an open dialog | the component |
| The private mode, of this device | `localStorage`, read by the frame (`router.tsx`), which tells `hideAmounts` of `format.ts` and draws the screen anew |

There is no store (Zustand, Redux, a context of our own): nothing needs one. Take one when a state that is only in the browser is shared by several screens.

## Requests

- A query is `queryOptions` in `api/`, the screen calls `useQuery(statusQuery)`. Its key starts with the area: `["trades", { asset }]`.
- Every query is asked again each 5 minutes while the screen is visible (`main.tsx`): snapshots come by themselves. One that reads much of D1 is asked at most once an hour (`ALL_TIME` of `api/allTime.ts`): `cloudflare.md`.
- A mutation is a hook in `api/`. After it succeeds the queries it changes are invalidated, all of them for what moves the portfolio: the server counts again, the dashboard does not patch numbers.
- The states of a request (loading, empty, failed, partial) are in `design.md`: a screen shows every one.

## Addresses

- `Link` and `useNavigate` take an address as the router knows it; a wrong one is a type error. In a screen: `getRouteApi("/app/assets/trades")` for its filters (`app` is the frame, not a part of the address).
- A new screen: its folder, a route in `router.tsx`, a line in `NAV` (five now: e2e checks they fit at 320px, a sixth has to be checked there), its name in the border of `screens/**` in `.oxlintrc.json`. A part of a screen at an address of its own is a tab, not a line in `NAV`: "Trades" of "Assets" (`screens/shared/AssetsHeader.tsx`).
- The card of one thing, opened from a row of its list, is a screen under the list's address with a word of its own, so that it cannot be taken for a tab: `/assets/coin/$asset`. Its `PageHeader` has `back`: an app on a phone's home screen has no "Back".
- A new path of the Worker (`/mcp`) is not a screen: `cloudflare.md`.

## Forms

`screens/trades/AddTrade.tsx` is the example to copy.

- `react-hook-form` with `zodResolver` and the schema from `contract`: the same one checks the request in the Worker. `register` works with our `Input` and `AmountInput`; `Segmented` and `Select` need a `Controller`.
- `screens/shared/form.tsx`: `submit` puts what the server refused (422) at its field, `FormError` shows the rest, `FormActions` are the buttons. The rules are the server's: the dashboard does not repeat them.

Tables and charts are ours (`DataTable`, `ValueChart`, `LineChart`, `BarChart`, `ShareChart`): no library for them. One exception: `PriceChart`, candles with marks of trades, is drawn by Lightweight Charts. Import it only lazily, as `screens/assets/PriceHistory.tsx` does: the library is in a chunk of its own.
