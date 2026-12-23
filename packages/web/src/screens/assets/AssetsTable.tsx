import type { Assets } from "@stackwatch/contract/assets";
import { Link } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { price, quantity, share } from "../../format.ts";
import { Asset as AssetName } from "../../ui/Asset.tsx";
import { Badge } from "../../ui/Badge.tsx";
import { type Column, DataTable } from "../../ui/DataTable.tsx";
import { Hint } from "../../ui/Hint.tsx";
import { Change, Dash, Money } from "../../ui/Money.tsx";

export type Asset = Assets["assets"][number];

const COLUMNS: Column<Asset>[] = [
  {
    key: "asset",
    header: "Asset",
    text: true,
    sort: ({ asset }) => asset,
    cell: ({ asset, qty }) => (
      <AssetName symbol={asset} badge={qty.startsWith("-") && <Badge>Loan</Badge>} />
    ),
  },
  {
    // Of different coins: there is nothing to sort by.
    key: "quantity",
    header: "Quantity",
    detail: true,
    cell: ({ qty, tradesQty }) => (
      <>
        {tradesQty !== null && (
          <TriangleAlert
            role="img"
            aria-label="Differs from the trades"
            className="mr-1.5 inline size-4 align-text-bottom text-warn"
          />
        )}
        {quantity(qty)}
      </>
    ),
  },
  {
    key: "price",
    header: "Price",
    detail: true,
    sort: ({ priceUsd }) => priceUsd,
    cell: ({ priceUsd }) => (priceUsd === null ? <Dash /> : price(priceUsd)),
  },
  {
    key: "value",
    header: "Value",
    sort: ({ valueUsd }) => valueUsd,
    cell: ({ valueUsd, stale }) =>
      valueUsd === null ? <Dash /> : <Money value={valueUsd} carried={stale} />,
  },
  {
    key: "share",
    header: "Share",
    detail: true,
    sort: (asset) => asset.share,
    cell: (asset) => (asset.share === null ? <Dash /> : share(asset.share)),
  },
  {
    key: "average",
    header: "Average price",
    detail: true,
    hint: (
      <Hint about="the average price">
        What a coin cost you, fees included. Rewards count as bought at $0, so they lower it, and
        all they are worth is in the PnL. The interest an exchange pays in a coin is counted by
        itself; add others (an airdrop, Launchpool) on the “Trades” tab.
      </Hint>
    ),
    sort: ({ averagePriceUsd }) => averagePriceUsd,
    cell: ({ averagePriceUsd }) => (averagePriceUsd === null ? <Dash /> : price(averagePriceUsd)),
  },
  {
    key: "pnl",
    header: "PnL",
    sort: ({ unrealizedPnl }) => unrealizedPnl?.usd ?? null,
    cell: ({ unrealizedPnl }) => <Change value={unrealizedPnl?.usd ?? null} />,
  },
  {
    key: "pnlRatio",
    header: "PnL %",
    detail: true,
    sort: ({ unrealizedPnl }) => unrealizedPnl?.ratio ?? null,
    cell: ({ unrealizedPnl }) => <Change value={unrealizedPnl?.ratio ?? null} as="percent" />,
  },
];

/**
 * Worth less than a dollar either way: crumbs. One without a price or with a warning has something
 * to say, so it stays.
 */
const isCrumbs = ({ valueUsd, tradesQty }: Asset) =>
  valueUsd !== null && tradesQty === null && Math.abs(Number(valueUsd)) < 1;

export function AssetsTable({ assets, loading }: { assets: Asset[]; loading: boolean }) {
  return (
    <DataTable
      label="Assets"
      columns={COLUMNS}
      rows={assets}
      rowKey={({ asset }) => asset}
      rowName={({ asset }) => asset}
      defaultSort={{ key: "value", direction: "desc" }}
      rowLink={({ asset }) => <Link to="/assets/coin/$asset" params={{ asset }} />}
      loadingRows={loading ? 5 : 0}
      collapse={{ is: isCrumbs, why: "Under $1" }}
    />
  );
}
