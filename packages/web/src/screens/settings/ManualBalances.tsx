import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { type Balance, balancesQuery, useChangeBalance } from "../../api/balances.ts";
import { date, quantity } from "../../format.ts";
import { Asset } from "../../ui/Asset.tsx";
import { Button, IconButton } from "../../ui/Button.tsx";
import { type Column, DataTable } from "../../ui/DataTable.tsx";
import { ConfirmDialog, Dialog } from "../../ui/Dialog.tsx";
import { Hint } from "../../ui/Hint.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Empty, Section } from "../../ui/Section.tsx";
import { useToast } from "../../ui/Toaster.tsx";
import { useRefresh } from "../shared/Snapshot.tsx";
import { AddBalanceForm, ChangeBalanceForm } from "./BalanceForms.tsx";

const nameOf = ({ asset, place }: Balance) => `${asset} in ${place}`;

const COLUMNS: Column<Balance>[] = [
  {
    key: "balance",
    header: "Balance",
    text: true,
    cell: ({ asset, place }) => <Asset symbol={asset} name={place} />,
  },
  { key: "quantity", header: "Quantity", cell: ({ qty }) => quantity(qty) },
  {
    key: "updated",
    header: "Written down",
    detail: true,
    cell: ({ updatedAt }) => date(updatedAt),
  },
];

/** What is open: the balance stays while its dialog goes away. */
type Open = { what: "add" | "change" | "remove" | null; balance?: Balance };

export function ManualBalances() {
  const balances = useQuery(balancesQuery);
  const [{ what, balance }, setOpen] = useState<Open>({ what: null });
  const { mutateAsync, isPending } = useChangeBalance();
  const { refresh } = useRefresh();
  const toast = useToast();

  // Closed halfway, a dialog would not say how it ended.
  const close = () => {
    if (!isPending) setOpen({ what: null, ...(balance && { balance }) });
  };
  /** It is saved whatever becomes of the snapshot. */
  async function save(change: Parameters<typeof mutateAsync>[0], done: string) {
    await mutateAsync(change);
    setOpen({ what: null, ...(balance && { balance }) });
    toast.done(done);
    refresh();
  }

  const list = balances.data?.balances ?? [];
  return (
    <Section
      className="mt-12"
      title="Manual balances"
      hint={
        <Hint about="manual balances">
          Coins that stackwatch cannot see by itself: on another exchange, on other chains. What is
          in the wallets above is counted already. They are counted at Bybit’s prices. Trades,
          manual ones too, do not change them.
        </Hint>
      }
      actions={
        <Button icon={Plus} onClick={() => setOpen({ what: "add" })}>
          Add balance
        </Button>
      }
    >
      {balances.isError && (
        <Notice
          tone="error"
          title="Could not load the manual balances"
          action={
            <Button size="sm" busy={balances.isFetching} onClick={() => void balances.refetch()}>
              Try again
            </Button>
          }
        >
          {balances.error.message}
        </Notice>
      )}
      {balances.data && list.length === 0 && (
        <Empty title="No manual balances">
          Add what you hold on other exchanges and chains, and it counts in the portfolio.
        </Empty>
      )}
      {(balances.isPending || list.length > 0) && (
        <DataTable
          label="Manual balances"
          columns={COLUMNS}
          rows={list}
          rowKey={({ accountId, asset }) => `${accountId}/${asset}`}
          rowName={nameOf}
          rowAction={(row) => (
            <>
              <IconButton
                icon={Pencil}
                label={`Change ${nameOf(row)}`}
                onClick={() => setOpen({ what: "change", balance: row })}
              />
              <IconButton
                icon={Trash2}
                label={`Remove ${nameOf(row)}`}
                onClick={() => setOpen({ what: "remove", balance: row })}
              />
            </>
          )}
          loadingRows={balances.isPending ? 2 : 0}
        />
      )}
      <Dialog
        open={what === "add"}
        onOpenChange={close}
        title="Add a balance"
        description="Of a coin that Bybit trades for USDT, or of USDT itself."
      >
        <AddBalanceForm
          onSave={(added) => save({ add: added }, "Balance added")}
          onCancel={close}
        />
      </Dialog>
      {balance && (
        <>
          <Dialog
            open={what === "change"}
            onOpenChange={close}
            title={`Change ${nameOf(balance)}`}
            description="Earlier snapshots keep the old quantity, but show the new name of the place."
          >
            <ChangeBalanceForm
              balance={balance}
              inPlace={list.filter(({ accountId }) => accountId === balance.accountId).length}
              onSave={(to) => save({ change: balance, to }, "Balance changed")}
              onCancel={close}
            />
          </Dialog>
          <ConfirmDialog
            open={what === "remove"}
            onOpenChange={close}
            title={`Remove ${nameOf(balance)}?`}
            description="New snapshots will not include it. The past ones stay, so the chart gets a step down."
            action="Remove"
            busy={isPending}
            onConfirm={() =>
              void save({ remove: balance }, "Balance removed").catch((error: Error) => {
                setOpen({ what: null, balance });
                toast.failed("The balance was not removed", error.message);
              })
            }
          />
        </>
      )}
    </Section>
  );
}
