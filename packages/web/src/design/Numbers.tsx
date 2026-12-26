import { Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import {
  clock,
  date,
  money,
  moneyChange,
  percent,
  percentChange,
  price,
  quantity,
  share,
} from "../format.ts";
import { PageHeader } from "../ui/AppShell.tsx";
import { Allocation } from "../ui/charts/Allocation.tsx";
import { Address, Asset } from "../ui/Asset.tsx";
import { Badge } from "../ui/Badge.tsx";
import { IconButton } from "../ui/Button.tsx";
import { DataTable, type Column } from "../ui/DataTable.tsx";
import { Hint } from "../ui/Hint.tsx";
import { Change, Dash, Money } from "../ui/Money.tsx";
import { Segmented } from "../ui/Segmented.tsx";
import { ValueChart } from "../ui/charts/ValueChart.tsx";
import {
  ASSETS,
  BY_PLACE,
  historyOf,
  PERIODS,
  POSITIONS,
  TOTAL,
  TOTAL_PNL,
  TRADES,
  type DemoAsset,
  type DemoPosition,
  type DemoTrade,
  type Period,
} from "./demo.ts";
import { Specimen } from "./Specimen.tsx";

const ASSET_COLUMNS: Column<DemoAsset>[] = [
  {
    key: "asset",
    header: "Asset",
    text: true,
    sort: (asset) => asset.name,
    cell: (asset) => (
      <Asset
        symbol={asset.symbol}
        name={asset.name}
        series={asset.series}
        badge={asset.manual && <Badge>Manual</Badge>}
      />
    ),
    total: "Total",
  },
  {
    key: "quantity",
    header: "Quantity",
    detail: true,
    cell: (asset) => (
      <span className="inline-flex items-center gap-1.5">
        {asset.mismatch && (
          <TriangleAlert aria-label="Differs from the trades" className="size-4 text-warn" />
        )}
        {quantity(asset.quantity)}
      </span>
    ),
  },
  {
    key: "price",
    header: "Price",
    detail: true,
    sort: (asset) => asset.price,
    cell: (asset) => price(asset.price),
  },
  {
    key: "value",
    header: "Value",
    sort: (asset) => asset.value,
    cell: (asset) => <Money value={asset.value} carried={asset.carried ?? false} />,
    total: money(TOTAL),
  },
  {
    key: "share",
    header: "Share",
    detail: true,
    sort: (asset) => asset.share,
    cell: (asset) => share(asset.share),
  },
  {
    key: "average",
    header: "Average price",
    detail: true,
    hint: <Hint about="the average price">A hint of a sorted column stands beside it.</Hint>,
    sort: (asset) => asset.average,
    cell: (asset) => (asset.average === null ? <Dash /> : price(asset.average)),
  },
  {
    key: "pnl",
    header: "PnL",
    sort: (asset) => asset.pnl,
    cell: (asset) => <Change value={asset.pnl} />,
    total: <Change value={TOTAL_PNL} />,
  },
  {
    key: "pnlRatio",
    header: "PnL %",
    detail: true,
    sort: (asset) => asset.pnlRatio,
    cell: (asset) => <Change value={asset.pnlRatio} as="percent" />,
  },
];

const POSITION_COLUMNS: Column<DemoPosition>[] = [
  {
    key: "protocol",
    header: "Protocol",
    text: true,
    cell: (position) => (
      <Asset
        symbol={position.protocol}
        name={position.token}
        badge={position.loan && <Badge>Loan</Badge>}
      />
    ),
  },
  { key: "value", header: "Amount", cell: (position) => <Money value={position.value} /> },
  {
    key: "apy",
    header: "APY",
    detail: true,
    cell: (position) => (position.apy === null ? <Dash /> : percent(position.apy)),
  },
  { key: "income", header: "Income", cell: (position) => <Change value={position.income} /> },
];

const TRADE_COLUMNS: Column<DemoTrade>[] = [
  {
    key: "trade",
    header: "Trade",
    text: true,
    cell: (trade) => (
      <Asset
        symbol={trade.symbol}
        name={clock(trade.at)}
        badge={trade.manual && <Badge>Manual</Badge>}
      />
    ),
  },
  { key: "kind", header: "Type", text: true, cell: (trade) => trade.kind },
  {
    key: "quantity",
    header: "Quantity",
    cell: (trade) => (
      <>
        {quantity(trade.quantity)}
        {trade.price !== null && (
          <div className="text-caption whitespace-normal text-ink-soft">
            1 {trade.symbol} = {price(trade.price)}
          </div>
        )}
      </>
    ),
  },
  {
    key: "total",
    header: "Total",
    detail: true,
    cell: (trade) => (trade.total === null ? <Dash /> : money(trade.total)),
  },
];

const FORMATS: [string, string[]][] = [
  ["money", [money("48217.36"), money("-2000"), money("0.004")]],
  ["price", [price("104312.5"), price("0.9998"), price("0.00001234")]],
  ["quantity", [quantity("21400000"), quantity("3.10074511"), quantity("0.21840001")]],
  ["percent, share", [percent("0.0412"), share("0.473"), share("0.0004")]],
  [
    "moneyChange, percentChange",
    [moneyChange("312.2"), percentChange("-0.0846"), moneyChange("0.001")],
  ],
];

export function Numbers() {
  const [period, setPeriod] = useState<Period>("1W");
  return (
    <>
      <PageHeader title="Numbers, tables and charts" />
      <Specimen
        title="Numbers"
        from="format.ts, Money.tsx"
        note="A change always has its sign, then a colour. Too small to show is not zero, and nothing to show is a dash."
      >
        <dl className="num grid max-w-3xl grid-cols-[auto_1fr] gap-x-6">
          {FORMATS.map(([name, examples]) => (
            <div
              key={name}
              className="col-span-2 grid grid-cols-subgrid items-baseline border-t border-line py-2.5 first:border-t-0 max-sm:grid-cols-1"
            >
              <dt className="text-caption text-ink-faint">
                <code>{name}</code>
              </dt>
              <dd className="grid grid-cols-3 gap-4 text-right">
                {examples.map((example) => (
                  <span key={example}>{example}</span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 flex flex-wrap items-baseline gap-x-8 gap-y-3">
          <Money value="12704.43" size="figure" />
          <Change value="312.2" />
          <Change value="-0.0846" as="percent" />
          <Change value="0" />
          <Change value={null} />
          <Money value="6120.4" carried />
          <Address value="0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045" />
        </div>
      </Specimen>
      <Specimen
        title="Table"
        from="DataTable.tsx"
        note="Sorted by a button in the header. Where it is narrow, two or three columns stay and the rest opens under the row; nothing scrolls sideways. What a row has besides its columns opens under it at any width. A dotted line marks a value carried over, a triangle a quantity that differs from the trades. Rows of crumbs are put away under one that opens them. A row that leads to a card of its own is pressed as a whole. Rows in the order of time go under a heading of their day."
      >
        <DataTable
          label="Assets"
          columns={ASSET_COLUMNS}
          rows={ASSETS}
          rowKey={(asset) => asset.symbol}
          rowName={(asset) => asset.name}
          defaultSort={{ key: "value", direction: "desc" }}
          rowLink={() => <a href="#numbers" />}
          collapse={{ is: (asset) => Number(asset.value) < 1, why: "Under $1" }}
        />
        <div className="mt-12 grid gap-x-12 gap-y-10 xl:grid-cols-2">
          <DataTable
            label="Stablecoins"
            columns={POSITION_COLUMNS}
            rows={POSITIONS}
            rowKey={(position) => position.protocol + String(position.loan)}
            rowName={(position) => position.protocol}
            rowMore={(position) => !position.loan && `${position.token}, in one contract`}
          />
          <DataTable
            label="Trades"
            columns={TRADE_COLUMNS}
            rows={TRADES}
            rowKey={(trade) => trade.id}
            rowName={(trade) => `${trade.kind} ${trade.symbol}`}
            group={(trade) => date(trade.at)}
            rowAction={(trade) =>
              trade.manual && (
                <IconButton icon={Trash2} label={`Delete ${trade.kind} ${trade.symbol}`} />
              )
            }
          />
        </div>
      </Specimen>
      <Specimen
        title="Value chart"
        from="ValueChart.tsx"
        note="Read it with a pointer, a finger or the arrow keys. The line is not green or red: its direction says that. Hours when a source was silent are dotted and hatched."
      >
        <ValueChart label="Portfolio value, example" points={historyOf(period)} />
        <Segmented
          label="Period"
          options={PERIODS}
          value={period}
          onChange={setPeriod}
          className="mt-3"
        />
      </Specimen>
      <Specimen
        title="Allocation"
        from="Allocation.tsx"
        note="One bar and a list instead of a pie: lengths compare better than angles and it fits a phone. A loan is an outline that takes its part back from the end."
      >
        <div className="max-w-xl">
          <Allocation
            label="Allocation by place, example"
            parts={BY_PLACE.map((part) => ({ ...part, carried: part.key === "Morpho" }))}
          />
        </div>
      </Specimen>
    </>
  );
}
