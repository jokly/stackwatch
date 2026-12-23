import { zodResolver } from "@hookform/resolvers/zod";
import { NewWallet } from "@stackwatch/contract/wallets";
import { useQuery } from "@tanstack/react-query";
import { Plus, Unplug } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useChangeWallet, type Wallet, walletsQuery } from "../../api/wallets.ts";
import { Address, Asset } from "../../ui/Asset.tsx";
import { Button, IconButton } from "../../ui/Button.tsx";
import { type Column, DataTable } from "../../ui/DataTable.tsx";
import { ConfirmDialog, Dialog } from "../../ui/Dialog.tsx";
import { Field, Input } from "../../ui/Field.tsx";
import { Hint } from "../../ui/Hint.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Empty, Section } from "../../ui/Section.tsx";
import { useToast } from "../../ui/Toaster.tsx";
import { FormActions, FormError, submit } from "../shared/form.tsx";
import { useRefresh } from "../shared/Snapshot.tsx";

const COLUMNS: Column<Wallet>[] = [
  { key: "wallet", header: "Wallet", text: true, cell: ({ name }) => <Asset symbol={name} /> },
  {
    key: "address",
    header: "Address",
    detail: true,
    cell: ({ address }) => <Address value={address} />,
  },
];

/** What is open: the wallet stays while its dialog goes away. */
type Open = { what: "add" | "disconnect" | null; wallet?: Wallet };

export function Wallets() {
  const wallets = useQuery(walletsQuery);
  const [{ what, wallet }, setOpen] = useState<Open>({ what: null });
  const { mutateAsync, isPending } = useChangeWallet();
  const { refresh } = useRefresh();
  const toast = useToast();

  const closed: Open = { what: null, ...(wallet && { wallet }) };
  // Closed halfway, a dialog would not say how it ended.
  const close = () => {
    if (!isPending) setOpen(closed);
  };
  /** It is saved whatever becomes of the snapshot. */
  async function save(change: Parameters<typeof mutateAsync>[0], done: string) {
    await mutateAsync(change);
    setOpen(closed);
    toast.done(done);
    refresh();
  }

  const list = wallets.data?.wallets ?? [];
  const missing = wallets.data?.missing;
  const ready = missing === null;
  const chains = new Intl.ListFormat("en").format(wallets.data?.chains ?? []);
  return (
    <Section
      className="mt-12"
      title="Wallets"
      hint={
        <Hint about="wallets">
          {wallets.data &&
            `Coins, deposits in protocols and loans of an address on ${chains}, as ${wallets.data.source} tells them. `}
          Only the public address is needed.
        </Hint>
      }
      actions={
        ready && (
          <Button icon={Plus} onClick={() => setOpen({ what: "add" })}>
            Add wallet
          </Button>
        )
      }
    >
      {wallets.isError && (
        <Notice
          tone="error"
          title="Could not load the wallets"
          action={
            <Button size="sm" busy={wallets.isFetching} onClick={() => void wallets.refetch()}>
              Try again
            </Button>
          }
        >
          {wallets.error.message}
        </Notice>
      )}
      {wallets.data && missing && (
        <Notice
          tone={list.length > 0 ? "warn" : "info"}
          title={`Wallets need ${wallets.data.source}, which is not set up`}
        >
          {missing} {list.length > 0 && "Until then their values stay as they were last read."}
        </Notice>
      )}
      {ready && list.length === 0 && (
        <Empty title="No wallets">
          Add an address, and what it holds on {chains} counts in the portfolio.
        </Empty>
      )}
      {(wallets.isPending || list.length > 0) && (
        <DataTable
          label="Wallets"
          columns={COLUMNS}
          rows={list}
          rowKey={({ accountId }) => accountId}
          rowName={({ name }) => name}
          rowAction={(row) => (
            <IconButton
              icon={Unplug}
              label={`Disconnect ${row.name}`}
              onClick={() => setOpen({ what: "disconnect", wallet: row })}
            />
          )}
          loadingRows={wallets.isPending ? 1 : 0}
        />
      )}
      <Dialog
        open={what === "add"}
        onOpenChange={close}
        title="Add a wallet"
        description="By its public address. stackwatch only reads, and never needs a private key or a seed phrase."
      >
        <AddWalletForm onSave={(added) => save({ add: added }, "Wallet added")} onCancel={close} />
      </Dialog>
      {wallet && (
        <ConfirmDialog
          open={what === "disconnect"}
          onOpenChange={close}
          title={`Disconnect ${wallet.name}?`}
          description="New snapshots will not include it. The past ones stay, so the chart gets a step down. You can add the address again."
          action="Disconnect"
          busy={isPending}
          onConfirm={() =>
            void save({ disconnect: wallet }, "Wallet disconnected").catch((error: Error) => {
              setOpen(closed);
              toast.failed("The wallet was not disconnected", error.message);
            })
          }
        />
      )}
    </Section>
  );
}

interface AddWalletFormProps {
  onSave: (wallet: NewWallet) => Promise<void>;
  onCancel: () => void;
}

function AddWalletForm({ onSave, onCancel }: AddWalletFormProps) {
  const form = useForm({
    resolver: zodResolver(NewWallet),
    defaultValues: { address: "", name: "" },
  });
  const { errors, isSubmitting } = form.formState;
  return (
    <form noValidate onSubmit={submit(form, onSave)} className="flex flex-col gap-4">
      <Field label="Address" error={errors.address?.message}>
        <Input
          {...form.register("address")}
          placeholder="0x…"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
      <Field
        label="Name"
        hint="How to call it here. Without one, the address shortened"
        error={errors.name?.message}
      >
        <Input {...form.register("name")} placeholder="Main wallet" />
      </Field>
      <FormError title="The wallet was not added" message={errors.root?.message} />
      <FormActions action="Add wallet" busy={isSubmitting} onCancel={onCancel} />
    </form>
  );
}
