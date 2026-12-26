import type { StableDeposit } from "../../api/stables.ts";
import { percent, quantity } from "../../format.ts";
import { Asset } from "../../ui/Asset.tsx";
import { Badge } from "../../ui/Badge.tsx";
import { type Column, DataTable } from "../../ui/DataTable.tsx";
import { Change, Dash, Money } from "../../ui/Money.tsx";
import { Parts } from "../shared/Parts.tsx";

const COLUMNS: Column<StableDeposit>[] = [
  {
    key: "deposit",
    header: "Deposit",
    text: true,
    cell: ({ protocol, asset, account, qty, parts }) => (
      <Asset
        symbol={protocol}
        name={
          <>
            {`${asset} · ${account}`}
            <Parts of={asset} parts={parts} />
          </>
        }
        badge={qty === "0" && <Badge>Closed</Badge>}
      />
    ),
  },
  { key: "quantity", header: "Quantity", detail: true, cell: ({ qty }) => quantity(qty) },
  {
    key: "value",
    header: "Value",
    cell: ({ valueUsd, stale }) =>
      valueUsd === null ? <Dash /> : <Money value={valueUsd} carried={stale} />,
  },
  {
    key: "days",
    header: "Data",
    detail: true,
    cell: ({ days }) => (days === null ? null : daysText(days)),
  },
  {
    key: "income",
    header: "Income",
    cell: (deposit) =>
      deposit.income ? <Change value={deposit.income.usd} /> : <TooEarly {...deposit} />,
  },
  {
    key: "apy",
    header: "APY",
    detail: true,
    cell: ({ income }) => (income?.apy ? percent(income.apy) : null),
  },
];

export const daysText = (days: number) => (days === 1 ? "1 day" : `${days} days`);

/** Why there is no income to show yet: never a zero. */
function TooEarly({ days, byHand }: StableDeposit) {
  if (days === null && byHand) return <Dash />;
  return (
    <span className="text-caption text-ink-faint">
      {days === null ? "Loading" : `${days} of 7 days`}
    </span>
  );
}

/** The largest first, as they come. */
export function DepositsTable({ deposits }: { deposits: StableDeposit[] }) {
  return (
    <DataTable
      label="Deposits"
      columns={COLUMNS}
      rows={deposits}
      rowKey={({ accountId, protocol, asset }) => `${accountId}/${protocol}/${asset}`}
      rowName={({ protocol, asset }) => `${asset} in ${protocol}`}
    />
  );
}
