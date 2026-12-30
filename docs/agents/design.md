# Design system

What a screen is made of. All of it is on one page: `pnpm dev`, then `/design` (`packages/web/src/design`, made-up data). The part "Together" is an overview put together from the components: start a screen from it.

## Where things are

| What | File in `packages/web/src` |
|---|---|
| Colours, sizes, radii | `styles.css`, `@theme` |
| Numbers and times as text | `format.ts` |
| Components | `ui/`, the charts and their parts in `ui/charts/`; behaviour from [Base UI](https://base-ui.com) |
| The page that shows them | `design/` |

## Rules

- A screen is put together from `ui/`. Look in the table below before you write markup for a look; what is missing becomes a component or a variant there, not a one-off in the screen. No second library of components, charts or icons (icons: `lucide-react`).
- Only names from the theme. Tailwind's own colours, sizes, radii and shadows are off: `text-red-500`, `text-sm` or `rounded-lg` does nothing. No `[#…]` and no `style` for a look; a value that is missing is added to the theme and to `/design`.
- `gain` and `loss` are the sign of a change in money (`loss` also an error), `warn` is data that is old, partial or does not add up, `lume` is what is live, selected or focused. None of them decorates or marks a category: a sale is not a loss. One exception: on `PriceChart` a B is green and an S red, as traders read them. A sign, an icon or a word always stands next to the colour.
- Amounts and ratios stay text from the API to the component: `format.ts`, `Money`, `Change`, `Allocation`, `ValueChart` and the `sort` of a column take `"48217.364"`, not a number. The dashboard calculates none of them: a total, a share or a PnL that is missing is added to the API. `Number()` only for what is drawn, put in order or put away (a row under $1).
- A number goes through `format.ts`, `Money` or `Change`: the private mode hides an amount or a quantity there, and only there. Nothing to show is a `Dash`, never a zero. One `Money size="hero"` per screen.
- Numbers in a column: right, class `num` (DataTable does both).
- BTC and ETH as what the portfolio is compared with are always `series-2` and `series-4`, whatever is held; the coins next to them `series-1`, as in "By kind".
- An asset has one colour everywhere: `assignSeries` gets the assets in an order that does not follow the prices.
- What can be pressed has the pointer cursor by one rule in `styles.css` (buttons, radios, options, not the disabled ones): no `cursor-…` class in a component.
- One `primary` button per screen or dialog. An action keeps its verb: "Add trade" in the button, "Trade added" in the toast.
- Sections are told apart by space (`mt-12`) and a heading. `Panel` is for what is set apart: a form, a block of settings.
- Texts: plain words, sentence case. An error says what happened and what to do.

## Which component

| Need | Take |
|---|---|
| The frame and the navigation | `AppShell`, `NavItem` (a router's link goes into `render`), `PageHeader` |
| Parts of a screen, each at its own address | `Tabs` with a `Tab` per part (a router's link goes into `render`), under the `PageHeader` |
| How fresh the numbers are, "Refresh" | `SnapshotStatus` of `screens/shared` in the `PageHeader`, on every screen with numbers |
| The value over time | `ValueChart`; `signed` for one that goes below zero, as the PnL |
| What grew better from the same start, in percents | `LineChart`: `ink` for the line it is about, the names and the numbers above; on a phone there are no names at the lines |
| What each day, week or month brought | `BarChart` |
| The price of a coin, with its buys and sells | `PriceChart`, loaded lazily: `frontend.md`. A candle up is `gain`, down is `loss`; so are its marks, B and S |
| How the parts of a whole moved | `ShareChart`, in the colours of `Allocation` |
| What the portfolio consists of | `Allocation` |
| One number with its name: cost, profit | `Stat` |
| An asset or a protocol, in a table or a list | `Asset`, with its `series` colour where the allocation is on the screen |
| An address of a wallet | `Address`: shortened, copied whole |
| A source and how its last sync went | `SourceRow` in a `ul` |
| A mark next to a name: a loan, a manual record | `Badge` |
| An action | `Button`; an icon alone: `IconButton` |
| A list with numbers | `DataTable`. `detail: true` on the columns a phone does without, `rowMore` for what a row has besides its columns, opened under it at any width (the chains and contracts of a deposit), `rowAction` for what is done to a row, `rowLink` for a row that opens a card |
| A period, buy or sell | `Segmented`; more than five options or long ones: `Select` |
| A filter | `Select` with a `label`, in the `actions` of a `Section` |
| A form | `Dialog`, `Field`, `Input`, `AmountInput` for an amount or `Select`, the parts of `screens/shared/form.tsx` |
| Taking something away | `ConfirmDialog` |
| How a number is counted | `Hint`: it opens by a tap, a `Tooltip` does not. Of a column of a table: its `hint` |
| Why a number of a row may be wrong | `Hint` with `warn`, next to the name of the row |

## States every screen has

| State | Looks like |
|---|---|
| Loading | `Skeleton` in the size of the content, `loadingRows` of a table |
| Nothing yet | `Empty` with the action that fills it |
| The request failed | `Notice tone="error"` with "Try again"; the price of a coin that came before stays under it (`Loaded keep`) |
| A partial snapshot | `SnapshotStatus partial`, `Notice tone="warn"` that names the source, `carried` on the values, `partial` on the chart's points |
| The trade history is loading | `Notice tone="info"` that says up to when |
| The quantity differs from the trades | A triangle in the table, `Notice tone="warn"` |
| A loan | A negative amount and `Badge`; in `Allocation` a negative part |
| An action ended | `useToast`: `done` goes away, `failed` stays |

Dotted and hatched always means "carried over from an earlier snapshot". Use it for nothing else: a gap in a `LineChart` is what is not known.

## Changing it

- A new component or variant comes with its place on `/design`. `e2e/tests/design.spec.ts` checks every part of that page with axe and at 320px.
- `className` of a component is for its place (margin, width), not for its look.
- Look at it in a browser at 390px and 1440px.
- Text needs 4.5:1 on its surface, the border of a control 3:1. Any two `series` colours are at least 8 apart (OKLab ×100) under simulated protanopia and deuteranopia: measure a new one against all the others.
- The API of Base UI: `packages/web/node_modules/@base-ui/react/docs/react`, for the installed version.
