import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { Allocation } from "./Allocation.tsx";

const rows = () => screen.getAllByRole("listitem").map((row) => row.textContent);

it("lists the largest first and the loans last, with the shares it is given", () => {
  render(
    <Allocation
      label="By place"
      parts={[
        { key: "loan", label: "Loan", value: "-2000", share: "-0.2", series: "other" },
        { key: "aave", label: "Aave", value: "4000", share: "0.4", series: 2 },
        { key: "bybit", label: "Bybit", value: "8000", share: "0.8", series: 1 },
      ]}
    />,
  );
  expect(rows()).toEqual(["Bybit$8,000.0080.0%", "Aave$4,000.0040.0%", "Loan−$2,000.00−20.0%"]);
});

it("has no shares when the loans are larger than the rest", () => {
  render(
    <Allocation
      label="By place"
      parts={[
        { key: "aave", label: "Aave", value: "1000", share: null, series: 1 },
        { key: "loan", label: "Loan", value: "-1500", share: null, series: "other" },
      ]}
    />,
  );
  expect(rows()).toEqual(["Aave$1,000.00—", "Loan−$1,500.00—"]);
});

it("says in words which part is carried over", () => {
  render(
    <Allocation
      label="By place"
      parts={[
        { key: "aave", label: "Aave", value: "1000", share: "0.5", series: 1, carried: true },
        { key: "bybit", label: "Bybit", value: "1000", share: "0.5", series: 2 },
      ]}
    />,
  );
  expect(rows()).toEqual(["Aave$1,000.00, carried over50.0%", "Bybit$1,000.0050.0%"]);
});
