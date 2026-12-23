import { zodResolver } from "@hookform/resolvers/zod";
import { type Capital, CapitalAccountName } from "@stackwatch/contract/capital";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { type CapitalAccount, type CapitalEdit, useEditCapital } from "../../api/capital.ts";
import { money } from "../../format.ts";
import { Asset } from "../../ui/Asset.tsx";
import { Button, IconButton } from "../../ui/Button.tsx";
import { type Column, DataTable } from "../../ui/DataTable.tsx";
import { ConfirmDialog, Dialog } from "../../ui/Dialog.tsx";
import { Field, Input } from "../../ui/Field.tsx";
import { Dash, Money } from "../../ui/Money.tsx";
import { Empty, Section } from "../../ui/Section.tsx";
import { useToast } from "../../ui/Toaster.tsx";
import { FormActions, FormError, submit } from "../shared/form.tsx";

/** With what is on it in the newest record; null when it is not there. */
type Account = CapitalAccount & { usd: string | null };

const COLUMNS: Column<Account>[] = [
  { key: "account", header: "Account", text: true, cell: ({ name }) => <Asset symbol={name} /> },
  {
    key: "amount",
    header: "In the last record",
    detail: true,
    cell: ({ usd }) => (usd === null ? <Dash /> : <Money value={usd} />),
  },
];

/** What is open: the account stays while its dialog goes away. */
type Open = { what: "add" | "rename" | "delete" | null; account?: Account };

/** Where money is kept besides crypto. */
export function Accounts({ accounts, records }: Capital) {
  const [{ what, account }, setOpen] = useState<Open>({ what: null });
  const { mutateAsync, isPending } = useEditCapital();
  const toast = useToast();

  const closed: Open = { what: null, ...(account && { account }) };
  // Closed halfway, a dialog would not say how it ended.
  const close = () => {
    if (!isPending) setOpen(closed);
  };
  async function save(edit: CapitalEdit, done: string) {
    await mutateAsync(edit);
    setOpen(closed);
    toast.done(done);
  }

  const last = records[0]?.amounts ?? [];
  const rows = accounts.map((one) => ({
    ...one,
    usd: last.find(({ accountId }) => accountId === one.id)?.usd ?? null,
  }));
  return (
    <Section
      className="mt-12"
      title="Accounts"
      actions={
        <Button icon={Plus} onClick={() => setOpen({ what: "add" })}>
          Add account
        </Button>
      }
    >
      {rows.length === 0 ? (
        <Empty title="No accounts yet">
          A bank, cash, PayPal: what you keep in dollars besides crypto.
        </Empty>
      ) : (
        <DataTable
          label="Accounts"
          columns={COLUMNS}
          rows={rows}
          rowKey={({ id }) => String(id)}
          rowName={({ name }) => name}
          rowAction={(row) => (
            <>
              <IconButton
                icon={Pencil}
                label={`Rename ${row.name}`}
                onClick={() => setOpen({ what: "rename", account: row })}
              />
              <IconButton
                icon={Trash2}
                label={`Delete ${row.name}`}
                onClick={() => setOpen({ what: "delete", account: row })}
              />
            </>
          )}
        />
      )}
      <Dialog
        open={what === "add"}
        onOpenChange={close}
        title="Add an account"
        description={
          records.length === 0
            ? "A bank, cash, PayPal: what you keep in dollars besides crypto."
            : "If there was money on it before, enter it in the earlier records too: otherwise all of it will look saved."
        }
      >
        <AccountForm
          name=""
          action="Add account"
          failed="The account was not added"
          onSave={(added) => save({ addAccount: added }, "Account added")}
          onCancel={close}
        />
      </Dialog>
      {account && (
        <>
          <Dialog
            open={what === "rename"}
            onOpenChange={close}
            title={`Rename ${account.name}`}
            description="The past records show the new name too."
          >
            <AccountForm
              name={account.name}
              action="Rename"
              failed="The account was not renamed"
              onSave={(to) => save({ renameAccount: account, to }, "Account renamed")}
              onCancel={close}
            />
          </Dialog>
          <ConfirmDialog
            open={what === "delete"}
            onOpenChange={close}
            title={`Delete ${account.name}?`}
            description={
              account.usd === null
                ? "It is not in the last record, so no number changes. If earlier ones have it, they keep it."
                : `The past records keep it. The next one will be without it: its ${money(account.usd)} will leave your capital and lower Saved, unless the money is on another account by then.`
            }
            action="Delete"
            busy={isPending}
            onConfirm={() =>
              void save({ deleteAccount: account }, "Account deleted").catch((error: Error) => {
                setOpen(closed);
                toast.failed("The account was not deleted", error.message);
              })
            }
          />
        </>
      )}
    </Section>
  );
}

interface AccountFormProps {
  name: string;
  action: string;
  failed: string;
  onSave: (account: CapitalAccountName) => Promise<void>;
  onCancel: () => void;
}

function AccountForm({ name, action, failed, onSave, onCancel }: AccountFormProps) {
  const form = useForm({ resolver: zodResolver(CapitalAccountName), defaultValues: { name } });
  const { errors, isSubmitting } = form.formState;
  return (
    <form noValidate onSubmit={submit(form, onSave)} className="flex flex-col gap-4">
      <Field label="Name" error={errors.name?.message}>
        <Input {...form.register("name")} placeholder="Bank" autoComplete="off" />
      </Field>
      <FormError title={failed} message={errors.root?.message} />
      <FormActions action={action} busy={isSubmitting} onCancel={onCancel} />
    </form>
  );
}
