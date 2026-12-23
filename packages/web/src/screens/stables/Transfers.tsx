import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Eye, EyeOff, Trash2 } from "lucide-react";
import { useState } from "react";
import type { StableDeposit } from "../../api/stables.ts";
import {
  type Transfer,
  transfersQuery,
  useCountTransfer,
  useDeleteTransfer,
} from "../../api/transfers.ts";
import { dateTime, quantity } from "../../format.ts";
import { Asset } from "../../ui/Asset.tsx";
import { Badge } from "../../ui/Badge.tsx";
import { Button, IconButton } from "../../ui/Button.tsx";
import { type Column, DataTable } from "../../ui/DataTable.tsx";
import { ConfirmDialog } from "../../ui/Dialog.tsx";
import { Hint } from "../../ui/Hint.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Empty, Section } from "../../ui/Section.tsx";
import { useToast } from "../../ui/Toaster.tsx";
import { AddTransfer } from "./AddTransfer.tsx";
import { UnmatchedNotice } from "./Unmatched.tsx";

const DIRECTIONS = { in: "Put in", out: "Taken out" };
const amountOf = ({ qty, paidIn }: Transfer) => `${quantity(qty)} ${paidIn}`;
const nameOf = (transfer: Transfer) =>
  `${DIRECTIONS[transfer.direction]} ${amountOf(transfer)}, ${dateTime(transfer.at)}`;

const COLUMNS: Column<Transfer>[] = [
  {
    key: "transfer",
    header: "Transfer",
    text: true,
    cell: ({ protocol, at }) => <Asset symbol={protocol} name={dateTime(at)} />,
  },
  {
    key: "direction",
    header: "Type",
    text: true,
    cell: ({ direction, url, counted }) => (
      <span className="inline-flex flex-wrap items-center gap-x-2">
        {DIRECTIONS[direction]}
        {url && <Badge>{counted ? "Found" : "Not counted"}</Badge>}
      </span>
    ),
  },
  { key: "amount", header: "Amount", cell: amountOf },
  {
    key: "deposit",
    header: "Deposit",
    detail: true,
    cell: ({ asset, account }) => `${asset} · ${account}`,
  },
];

/**
 * What was put into the deposits and taken out. Nothing while there is no deposit that needs it:
 * an exchange tells the interest of its own.
 */
export function Transfers({ deposits }: { deposits: StableDeposit[] }) {
  const transfers = useQuery(transfersQuery);
  const [asking, setAsking] = useState(false);
  const [chosen, setChosen] = useState<Transfer>();

  const list = transfers.data?.transfers ?? [];
  const unmatched = transfers.data?.unmatched ?? [];
  const [first, ...others] = deposits.filter(({ byHand }) => byHand);
  if (!first && list.length === 0 && unmatched.length === 0) return null;
  return (
    <Section
      className="mt-12"
      title="Transfers"
      hint={
        <Hint about="transfers">
          The income of a deposit in a protocol is how much it has grown, without what was added or
          taken out. Transfers of a wallet are found in its history by the syncs. Write down by hand
          only what is not in the list, with the time you moved it: without it a transfer looks like
          a gain or a loss. The first amount of a new deposit needs no record.
        </Hint>
      }
      actions={first && <AddTransfer deposits={[first, ...others]} />}
    >
      {transfers.isError && (
        <Notice
          tone="error"
          title="Could not load the transfers"
          action={
            <Button size="sm" busy={transfers.isFetching} onClick={() => void transfers.refetch()}>
              Try again
            </Button>
          }
        >
          {transfers.error.message}
        </Notice>
      )}
      <UnmatchedNotice unmatched={unmatched} />
      {transfers.data && list.length === 0 && (
        <Empty title="No transfers yet">
          What a wallet puts into a protocol or takes out comes here by itself. Add the rest each
          time you add to a deposit or take money out of it.
        </Empty>
      )}
      {(transfers.isPending || list.length > 0) && (
        <DataTable
          label="Transfers"
          columns={COLUMNS}
          rows={list}
          rowKey={({ id }) => String(id)}
          rowName={nameOf}
          rowAction={(transfer) =>
            transfer.url ? (
              <FoundActions transfer={transfer} url={transfer.url} />
            ) : (
              <IconButton
                icon={Trash2}
                label={`Delete ${nameOf(transfer)}`}
                onClick={() => {
                  setChosen(transfer);
                  setAsking(true);
                }}
              />
            )
          }
          loadingRows={transfers.isPending ? 2 : 0}
        />
      )}
      {chosen && (
        <DeleteTransfer transfer={chosen} open={asking} onClose={() => setAsking(false)} />
      )}
    </Section>
  );
}

/** One found in a wallet's history is not deleted, or the next sync would find it again. */
function FoundActions({ transfer, url }: { transfer: Transfer; url: string }) {
  const { mutate, isPending } = useCountTransfer();
  const toast = useToast();
  const counted = !transfer.counted;
  return (
    <>
      <IconButton
        icon={ExternalLink}
        label={`Open the transaction of ${nameOf(transfer)}`}
        href={url}
      />
      <IconButton
        icon={transfer.counted ? EyeOff : Eye}
        label={`${transfer.counted ? "Don't count" : "Count"} ${nameOf(transfer)}`}
        busy={isPending}
        onClick={() =>
          mutate(
            { id: transfer.id, counted },
            {
              onError: (error) =>
                toast.failed(
                  counted ? "The transfer is still not counted" : "The transfer is still counted",
                  error.message,
                ),
            },
          )
        }
      />
    </>
  );
}

interface DeleteTransferProps {
  transfer: Transfer;
  open: boolean;
  onClose: () => void;
}

function DeleteTransfer({ transfer, open, onClose }: DeleteTransferProps) {
  const { mutateAsync, isPending } = useDeleteTransfer();
  const toast = useToast();

  // Not the callbacks of `mutate`: they are gone with the section when the last transfer is.
  async function confirm() {
    try {
      await mutateAsync(transfer);
      toast.done("Transfer deleted");
    } catch (error) {
      toast.failed(
        "The transfer was not deleted",
        error instanceof Error ? error.message : undefined,
      );
    }
    onClose();
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isPending) onClose();
      }}
      title="Delete this transfer?"
      description={`${nameOf(transfer)}, ${transfer.asset} in ${transfer.protocol}. The income and the APY are counted again without it, balances stay.`}
      action="Delete"
      busy={isPending}
      onConfirm={() => void confirm()}
    />
  );
}
