import { Trash2 } from "lucide-react";
import { useState } from "react";
import { type Trade, useDeleteTrade } from "../../api/trades.ts";
import { clock, date, dateTime, money, price, quantity } from "../../format.ts";
import { Asset } from "../../ui/Asset.tsx";
import { Badge } from "../../ui/Badge.tsx";
import { IconButton } from "../../ui/Button.tsx";
import { type Column, DataTable } from "../../ui/DataTable.tsx";
import { ConfirmDialog } from "../../ui/Dialog.tsx";
import { Dash } from "../../ui/Money.tsx";
import { useToast } from "../../ui/Toaster.tsx";

const SIDES = { buy: "Buy", sell: "Sell", reward: "Reward" };
/** A reward was not bought: it has no price, total, fee or coin it was paid in. */
const paid = (trade: Trade, shown: string) => (trade.side === "reward" ? <Dash /> : shown);
const nameOf = (trade: Trade) => `${SIDES[trade.side]} ${trade.asset}, ${dateTime(trade.at)}`;

const COLUMNS: Column<Trade>[] = [
  {
    key: "trade",
    header: "Trade",
    text: true,
    cell: (trade) => (
      <Asset
        symbol={trade.asset}
        name={
          <>
            {/* The day is in the heading over the row, which a screen reader does not tie to it. */}
            <span className="sr-only">{date(trade.at)}, </span>
            {clock(trade.at)}
          </>
        }
        badge={trade.source === "manual" && <Badge>Manual</Badge>}
      />
    ),
  },
  { key: "side", header: "Type", text: true, cell: (trade) => SIDES[trade.side] },
  {
    key: "quantity",
    header: "Quantity",
    // The price under it: a phone shows no more columns.
    cell: (trade) => (
      <>
        {quantity(trade.qty)}
        {trade.side !== "reward" && (
          <div className="text-caption whitespace-normal text-ink-soft">
            1 {trade.asset} = {price(trade.priceUsd)}
          </div>
        )}
      </>
    ),
  },
  {
    key: "total",
    header: "Total",
    detail: true,
    cell: (trade) => paid(trade, money(trade.valueUsd)),
  },
  {
    key: "fee",
    header: "Fee",
    detail: true,
    // Paid in several coins it has no quantity.
    cell: (trade) =>
      paid(
        trade,
        trade.feeQty === null ? money(trade.feeUsd) : `${quantity(trade.feeQty)} ${trade.feeAsset}`,
      ),
  },
  {
    key: "pair",
    header: "Paid in",
    detail: true,
    cell: (trade) => paid(trade, trade.quoteAsset),
  },
  {
    key: "executions",
    header: "Executions",
    detail: true,
    cell: ({ executions }) => (executions > 1 ? executions : null),
  },
];

/** Newest first, as they come: a sort would cover only the pages that are loaded. */
export function TradeTable({ trades, loading }: { trades: Trade[]; loading: boolean }) {
  const [asking, setAsking] = useState(false);
  const [chosen, setChosen] = useState<Trade>();
  return (
    <>
      <DataTable
        label="Trades"
        columns={COLUMNS}
        rows={trades}
        rowKey={(trade) => String(trade.id)}
        rowName={nameOf}
        group={(trade) => date(trade.at)}
        rowAction={(trade) =>
          trade.source === "manual" && (
            <IconButton
              icon={Trash2}
              label={`Delete ${nameOf(trade)}`}
              onClick={() => {
                setChosen(trade);
                setAsking(true);
              }}
            />
          )
        }
        loadingRows={loading ? 8 : 0}
      />
      {chosen && <DeleteTrade trade={chosen} open={asking} onClose={() => setAsking(false)} />}
    </>
  );
}

interface DeleteTradeProps {
  trade: Trade;
  open: boolean;
  onClose: () => void;
}

function DeleteTrade({ trade, open, onClose }: DeleteTradeProps) {
  const { mutateAsync, isPending } = useDeleteTrade();
  const toast = useToast();

  // Not the callbacks of `mutate`: they are gone with the table when the last trade is.
  async function confirm() {
    try {
      await mutateAsync(trade);
      toast.done("Trade deleted");
    } catch (error) {
      toast.failed("The trade was not deleted", error instanceof Error ? error.message : undefined);
    }
    onClose();
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isPending) onClose();
      }}
      title="Delete this trade?"
      description={`${nameOf(trade)}: ${quantity(trade.qty)} ${trade.asset}${trade.side === "reward" ? "" : ` at ${price(trade.priceUsd)}`}. The average price and the PnL are counted again without it, balances stay.`}
      action="Delete"
      busy={isPending}
      onConfirm={() => void confirm()}
    />
  );
}
