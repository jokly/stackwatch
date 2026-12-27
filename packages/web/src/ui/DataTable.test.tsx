import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { expect, it } from "vitest";
import { DataTable, type Column } from "./DataTable.tsx";
import { Hint } from "./Hint.tsx";

interface Coin {
  name: string;
  pnl: string | null;
}
const COINS: Coin[] = [
  { name: "Solana", pnl: "120" },
  { name: "Tether", pnl: null },
  { name: "Bitcoin", pnl: "-40" },
  { name: "Ethereum", pnl: "9" },
];
const COLUMNS: Column<Coin>[] = [
  { key: "name", header: "Asset", sort: (coin) => coin.name, cell: (c) => c.name },
  { key: "pnl", header: "PnL", sort: (coin) => coin.pnl, detail: true, cell: (c) => c.pnl ?? "—" },
];

function open() {
  render(
    <DataTable
      label="Assets"
      columns={COLUMNS}
      rows={COINS}
      rowKey={(coin) => coin.name}
      rowName={(coin) => coin.name}
      defaultSort={{ key: "pnl", direction: "desc" }}
    />,
  );
  return within(screen.getByRole("table", { name: "Assets" }));
}
type Table = ReturnType<typeof open>;
const names = (table: Table) => table.getAllByRole("rowheader").map((cell) => cell.textContent);
const sortOf = (table: Table, name: string) =>
  table.getByRole("columnheader", { name }).getAttribute("aria-sort");

it("sorts by numbers, with the rows that have none last in both directions", async () => {
  const table = open();
  expect(names(table)).toEqual(["Solana", "Ethereum", "Bitcoin", "Tether"]);

  await userEvent.click(table.getByRole("button", { name: "PnL" }));
  expect(names(table)).toEqual(["Bitcoin", "Ethereum", "Solana", "Tether"]);
  expect(sortOf(table, "PnL")).toBe("ascending");
});

it("starts a text column from A and says which column is sorted", async () => {
  const table = open();
  await userEvent.click(table.getByRole("button", { name: "Asset" }));
  expect(names(table)).toEqual(["Bitcoin", "Ethereum", "Solana", "Tether"]);
  expect(sortOf(table, "Asset")).toBe("ascending");
  expect(sortOf(table, "PnL")).toBeNull();
});

it("a sorted column keeps its hint, beside the button", async () => {
  const hinted: Column<Coin> = {
    key: "pnl",
    header: "PnL",
    sort: (coin) => coin.pnl,
    hint: <Hint about="the PnL">How it is counted.</Hint>,
    cell: (c) => c.pnl,
  };
  render(
    <DataTable
      label="Hinted"
      columns={[hinted]}
      rows={COINS}
      rowKey={(coin) => coin.name}
      rowName={(coin) => coin.name}
    />,
  );
  const table = within(screen.getByRole("table", { name: "Hinted" }));
  await userEvent.click(table.getByRole("button", { name: "About the PnL" }));
  expect(await screen.findByText("How it is counted.")).toBeTruthy();
  expect(table.getByRole("button", { name: "PnL" })).toBeTruthy();
});

it("opens the details of one row and keeps them open when the order changes", async () => {
  const table = open();
  await userEvent.click(table.getByRole("button", { name: "Details of Solana" }));
  expect(table.getByRole("definition").textContent).toBe("120");

  await userEvent.click(table.getByRole("button", { name: "Asset" }));
  const opened = table.getAllByRole("button", { expanded: true });
  expect(opened.map((button) => button.getAttribute("aria-label"))).toEqual(["Details of Solana"]);
});

it("opens more of a row only where there is more, and leaves a table without it as it was", async () => {
  const [name] = COLUMNS;
  const shown = { rows: COINS, rowKey: (c: Coin) => c.name, rowName: (c: Coin) => c.name };
  render(
    <>
      <DataTable
        label="Places"
        columns={name ? [name] : []}
        {...shown}
        rowMore={(coin) => coin.name === "Solana" && "In two places"}
      />
      <DataTable label="None" columns={name ? [name] : []} {...shown} rowMore={() => null} />
    </>,
  );
  const table = within(screen.getByRole("table", { name: "Places" }));
  expect(table.queryByText("In two places")).toBeNull();
  const button = table.getByRole("button", { expanded: false });
  expect(button.getAttribute("aria-label")).toBe("Details of Solana");
  // Every row keeps the place of the button, so the columns stay in line.
  expect(table.getAllByRole("row").map((row) => row.children.length)).toEqual([2, 2, 2, 2, 2]);

  button.focus();
  await userEvent.keyboard("{Enter}");
  expect(table.getByText("In two places")).toBeTruthy();
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(
    screen.getByRole("table", { name: "None" }).querySelectorAll("tbody td, thead td"),
  ).toHaveLength(0);
});

it("starts a column in the same order from the picker of a narrow table", async () => {
  const table = open();
  await userEvent.click(screen.getByRole("combobox", { name: "Sort by" }));
  await userEvent.click(await screen.findByRole("option", { name: "Asset" }));
  expect(names(table)).toEqual(["Bitcoin", "Ethereum", "Solana", "Tether"]);
});
