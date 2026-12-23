import { expect, it } from "vitest";
import type { Listing } from "../assets/coin.ts";
import { decimal } from "../common/decimal.ts";
import { holdings } from "./holding.ts";
import { checkBalance, checkChange, manualReadings, placeOf } from "./manualBalance.ts";
import type { Position, Prices } from "./position.ts";
import { Refusal } from "../common/refusal.ts";
import { type Snapshot, takeSnapshot } from "./snapshot.ts";

const held = (accountId: string, asset: string, qty: string) => ({
  accountId,
  asset,
  qty: decimal(qty),
});
const at = (known: Record<string, string>): Prices => {
  return (asset) => (known[asset] === undefined ? null : decimal(known[asset]));
};
const onBybit = (asset: string, qty: string, price: string): Position => ({
  accountId: "bybit",
  asset,
  type: "wallet",
  protocol: null,
  qty: decimal(qty),
  priceUsd: decimal(price),
  valueUsd: decimal(qty).times(decimal(price)),
  stale: false,
});
const snapshotOf = (...positions: Position[]) =>
  takeSnapshot([{ accountId: "bybit", positions }], null, 5);
const positionsIn = (snapshot: Snapshot | null) =>
  snapshot?.positions.map(({ accountId, asset, qty, priceUsd, valueUsd, stale }) =>
    [accountId, asset, qty, priceUsd ?? "none", valueUsd ?? "none", stale ? "stale" : "new"].join(
      " ",
    ),
  );

const BALANCES = [held("okx", "BTC", "0.5"), held("okx", "USDT", "70"), held("cold", "BTC", "2")];

it("counts every place by the exchange's price, USDT as a dollar", () => {
  const snapshot = takeSnapshot(manualReadings(BALANCES, at({ BTC: "1000" }), null), null, 5);
  expect(positionsIn(snapshot)).toEqual([
    "okx BTC 0.5 1000 500 new",
    "okx USDT 70 1 70 new",
    "cold BTC 2 1000 2000 new",
  ]);
  expect([snapshot?.status, snapshot?.totalUsd.toFixed()]).toEqual(["ok", "2570"]);
});

it("without the exchange takes the quantities of now and the prices of the snapshot before", () => {
  // The dust's price is rounded to nothing like the real one: the larger position tells it.
  const before = snapshotOf(onBybit("BTC", "0.00001", "5000"), {
    ...onBybit("BTC", "3", "900"),
    accountId: "cold",
  });
  const snapshot = takeSnapshot(manualReadings(BALANCES, null, before), before, 6);
  expect(positionsIn(snapshot)).toEqual([
    "okx BTC 0.5 900 450 stale",
    "okx USDT 70 1 70 new",
    "cold BTC 2 900 1800 stale",
  ]);
  expect([snapshot?.status, snapshot?.totalUsd.toFixed()]).toEqual(["partial", "2320"]);
});

it("a coin nobody tells the price of is there, but in no total", () => {
  const balances = [held("okx", "GONE", "5"), held("okx", "USDT", "70")];
  const snapshot = takeSnapshot(manualReadings(balances, at({}), null), null, 5);
  expect(positionsIn(snapshot)).toEqual(["okx GONE 5 none none new", "okx USDT 70 1 70 new"]);
  expect(snapshot?.totalUsd.toFixed()).toBe("70");
});

it("a coin both on Bybit and in a place is one asset", () => {
  const readings = [
    { accountId: "bybit", positions: [onBybit("BTC", "1.5", "1000")] },
    ...manualReadings([held("cold", "BTC", "0.5")], at({ BTC: "1000" }), null),
  ];
  const snapshot = takeSnapshot(readings, null, 5);
  const [btc, ...others] = snapshot ? holdings(snapshot, [], null) : [];
  expect(others).toEqual([]);
  expect([btc?.qty, btc?.priceUsd, btc?.valueUsd].map(String)).toEqual(["2", "1000", "2000"]);
});

it("a name in other letters and with spaces around is the same place", () => {
  expect(placeOf("  OKX ", [])).toEqual({ accountId: "manual:okx", name: "OKX" });
  const places = [
    { accountId: "manual:okx", name: "OKX" },
    { accountId: "manual:холодный кошелёк", name: "холодный кошелёк" },
  ];
  expect(placeOf(" okx", places).accountId).toBe("manual:okx");
  // Ё of two characters, as macOS may write it.
  expect(placeOf("Холодный  КОШЕЛЁК".normalize("NFD"), places).accountId).toBe(
    "manual:холодный кошелёк",
  );
});

it("a renamed place is found by its new name, and its old one is a new place", () => {
  const places = [{ accountId: "manual:okx", name: "Kraken" }];
  expect(placeOf("kraken", places).accountId).toBe("manual:okx");
  expect(placeOf("OKX", places)).toEqual({ accountId: "manual:okx:2", name: "OKX" });
  // Somebody has named a place so.
  const others = [...places, { accountId: "manual:okx:2", name: "OKX:2" }];
  expect(placeOf("OKX", others).accountId).toBe("manual:okx:3");
});

function faultsIn(check: () => void) {
  try {
    check();
    return [];
  } catch (error) {
    if (error instanceof Refusal) return Object.keys(error.faults);
    throw error;
  }
}

/** The accounts of a connected exchange. */
const TAKEN = ["Bybit", "Bybit Earn"];
const faultsOf = (place: string, asset: string, qty: string, listing: Listing, there = false) =>
  faultsIn(() =>
    checkBalance(placeOf(place, []), { asset, qty: decimal(qty) }, listing, there, TAKEN),
  );

it("takes USDT and what Bybit trades for it, once in a place", () => {
  expect(faultsOf("OKX", "USDT", "1", "unlisted")).toEqual([]);
  expect(faultsOf("OKX", "BTC", "1", "listed")).toEqual([]);
  expect(faultsOf("OKX", "BTC", "1", "listed", true)).toEqual(["asset"]);
  expect(faultsOf("OKX", "NOPE", "0", "unlisted")).toEqual(["asset", "qty"]);
  expect(faultsOf("OKX", "BTC", "1", "unknown")).toEqual(["asset"]);
  expect(faultsOf("bybit", "BTC", "1", "listed")).toEqual(["place"]);
});

it("a new name may be the place's own in other letters, not another place's nor an exchange's", () => {
  const places = [
    { accountId: "manual:okx", name: "OKX" },
    { accountId: "manual:phone", name: "Old phone" },
  ];
  const faults = (name: string, qty = "1") =>
    faultsIn(() => checkChange({ accountId: "manual:phone", name }, decimal(qty), places, TAKEN));
  expect(faults("Old Phone")).toEqual([]);
  expect(faults("Kraken")).toEqual([]);
  expect(faults("okx")).toEqual(["place"]);
  expect(faults("BYBIT EARN", "0")).toEqual(["place", "qty"]);
});
