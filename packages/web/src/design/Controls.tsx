import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { PageHeader } from "../ui/AppShell.tsx";
import { Button, IconButton } from "../ui/Button.tsx";
import { ConfirmDialog, Dialog, DialogActions } from "../ui/Dialog.tsx";
import { AmountInput, Field, Input } from "../ui/Field.tsx";
import { Hint } from "../ui/Hint.tsx";
import { Panel } from "../ui/Section.tsx";
import { Segmented } from "../ui/Segmented.tsx";
import { Select } from "../ui/Select.tsx";
import { Tab, Tabs } from "../ui/Tabs.tsx";
import { useToast } from "../ui/Toaster.tsx";
import { PERIODS, type Period } from "./demo.ts";
import { Specimen, Variant } from "./Specimen.tsx";

const SIDES = [
  { value: "buy", label: "Buy" },
  { value: "sell", label: "Sell" },
] as const;
const COINS = [
  { value: "BTC", label: "Bitcoin" },
  { value: "ETH", label: "Ethereum" },
  { value: "SOL", label: "Solana" },
] as const;
const COIN_FILTER = [{ value: "all", label: "All" }, ...COINS] as const;

export function Controls() {
  const [period, setPeriod] = useState<Period>("1M");
  const [coin, setCoin] = useState<(typeof COIN_FILTER)[number]["value"]>("all");
  return (
    <>
      <PageHeader title="Controls" />
      <Specimen
        title="Button"
        from="Button.tsx"
        note="One primary per screen or dialog. Under a finger every button is 44px high; with a mouse 36. A button that works keeps its name."
      >
        <div className="flex flex-wrap gap-x-8 gap-y-6">
          <Variant name="primary">
            <Button variant="primary" icon={Plus}>
              Add trade
            </Button>
          </Variant>
          <Variant name="secondary">
            <Button>Cancel</Button>
          </Variant>
          <Variant name="ghost, small">
            <Button variant="ghost" size="sm" icon={Pencil}>
              Edit
            </Button>
          </Variant>
          <Variant name="danger">
            <Button variant="danger">Stop tracking</Button>
          </Variant>
          <Variant name="busy">
            <Button variant="primary" busy>
              Add trade
            </Button>
          </Variant>
          <Variant name="disabled">
            <Button disabled>Load more</Button>
          </Variant>
          <Variant name="IconButton">
            <IconButton icon={Trash2} label="Delete the trade" />
          </Variant>
          <Variant name="IconButton href">
            <IconButton
              icon={ExternalLink}
              label="Open the transaction"
              href="https://basescan.org"
            />
          </Variant>
        </div>
      </Specimen>
      <Specimen
        title="Choice"
        from="Segmented.tsx, Select.tsx, Tabs.tsx"
        note="Up to five short options are all in sight, the arrow keys move between them. More of them go into a select; as a filter it carries its own label. Tabs look the same but are links: each part of a screen has its own address. A screen opened from another, as a coin's card, has a way back above its title."
      >
        <div className="flex flex-wrap items-end gap-x-8 gap-y-6">
          <Variant name="Segmented">
            <Segmented label="Period" options={PERIODS} value={period} onChange={setPeriod} />
          </Variant>
          <Variant name="Select as a filter">
            <Select label="Asset" options={COIN_FILTER} value={coin} onChange={setCoin} />
          </Variant>
          <Variant name="Tabs: parts of a screen, each at its address">
            <Tabs label="Assets">
              <Tab label="Holdings" href="#controls" current />
              <Tab label="Trades" href="#numbers" />
            </Tabs>
          </Variant>
          <Variant name="Back, above the title">
            <PageHeader title="SOL" back={{ label: "Assets", render: <a href="#controls" /> }} />
          </Variant>
        </div>
      </Specimen>
      <Specimen
        title="Field"
        from="Field.tsx"
        note="The label is always above. A hint says what to enter; an error says what is wrong and how to fix it, in the place of the hint. An amount takes a comma for a point."
      >
        <div className="grid gap-x-6 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Quantity" hint="Up to 8 decimals">
            <AmountInput suffix="BTC" />
          </Field>
          <Field label="EVM address" error="An address has 42 characters, this one has 40">
            <Input defaultValue="0xd8dA6BF26964aF9D7eEd9e03E53415D37aA960" spellCheck={false} />
          </Field>
          <Field label="Account" hint="Set by the source">
            <Input defaultValue="Bybit" disabled />
          </Field>
        </div>
      </Specimen>
      <Dialogs />
      <Specimen
        title="Hint and tooltip"
        from="Hint.tsx, Tooltip.tsx"
        note="A hint explains how a number is counted and opens by a tap too. A tooltip only names a button that has no text."
      >
        <span className="inline-flex items-center gap-1">
          Average price
          <Hint about="the average price">
            What one coin cost on average, with fees, over all buys. A sale does not change it.
          </Hint>
        </span>
        <span className="inline-flex items-center gap-1">
          Dec 31, 2026
          <Hint about="what is inexact here" warn>
            With a triangle it says why a number next to it may be wrong.
          </Hint>
        </span>
      </Specimen>
    </>
  );
}

function Dialogs() {
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(false);
  const toast = useToast();
  return (
    <Specimen
      title="Dialog and toast"
      from="Dialog.tsx, Toaster.tsx"
      note="A dialog holds a short form or a question; on a phone it comes from the bottom. A toast says how it ended when the screen does not show it. An error stays until it is dismissed."
    >
      <Panel className="flex flex-wrap gap-2">
        <Button onClick={() => setAdding(true)}>Add a trade</Button>
        <Button onClick={() => setRemoving(true)}>Stop tracking an address</Button>
        <Button onClick={() => toast.done("Trade added", "0.0184 BTC at $103,870.00")}>
          Show a toast
        </Button>
        <Button
          onClick={() =>
            toast.failed("The trade was not added", "The server answered 503. Try again.")
          }
        >
          Show an error
        </Button>
      </Panel>
      <Dialog
        open={adding}
        onOpenChange={setAdding}
        title="Add a trade"
        description="For trades your exchanges did not bring. It does not change the manual balance."
      >
        <TradeForm
          onCancel={() => setAdding(false)}
          onAdd={() => {
            setAdding(false);
            toast.done("Trade added");
          }}
        />
      </Dialog>
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title="Stop tracking 0xd8dA…6045?"
        description="New snapshots will not include it. The past ones stay, so the chart gets a step down."
        action="Stop tracking"
        onConfirm={() => {
          setRemoving(false);
          toast.done("Stopped tracking 0xd8dA…6045");
        }}
      />
    </Specimen>
  );
}

function TradeForm({ onAdd, onCancel }: { onAdd: () => void; onCancel: () => void }) {
  const [side, setSide] = useState<(typeof SIDES)[number]["value"]>("buy");
  const [coin, setCoin] = useState<(typeof COINS)[number]["value"] | null>("BTC");
  const [quantity, setQuantity] = useState("");
  const [tried, setTried] = useState(false);
  const valid = Number(quantity) > 0;

  function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (valid) onAdd();
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <Segmented label="Side" options={SIDES} value={side} onChange={setSide} stretch />
      <Field label="Asset">
        <Select options={COINS} value={coin} onChange={setCoin} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Quantity" error={tried && !valid ? "Enter an amount above zero" : undefined}>
          <AmountInput
            suffix={coin ?? ""}
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </Field>
        <Field label="Price">
          <AmountInput prefix="$" />
        </Field>
      </div>
      <Field label="Date">
        <Input type="datetime-local" />
      </Field>
      <DialogActions>
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary">
          Add trade
        </Button>
      </DialogActions>
    </form>
  );
}
