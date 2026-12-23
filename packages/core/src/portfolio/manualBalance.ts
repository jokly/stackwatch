import { type Listing, unpriced } from "../assets/coin.ts";
import { type Decimal, ZERO } from "../common/decimal.ts";
import { needsPrices, positionsOf, type Prices } from "./position.ts";
import { refuseFaults } from "../common/refusal.ts";
import { pricesOf, type Reading, type Snapshot } from "./snapshot.ts";

/**
 * A place outside the sources: another exchange, a cold wallet. An account of its own, with an ID
 * from its first name: it keeps the ID under a new one, so a place is found by its name only.
 */
export type Place = { accountId: string; name: string };

export type ManualBalance = { accountId: string; asset: string; qty: Decimal };

export const spelled = (name: string): string => name.normalize("NFC").trim().replace(/\s+/g, " ");
/** ` OKX` and `okx` are one place. */
const isSameName = (a: string, b: string) => spelled(a).toLowerCase() === spelled(b).toLowerCase();

/** The place of this name, or a new one. `places`: all there are, the ones that win first. */
export function placeOf(name: string, places: Place[]): Place {
  const written = spelled(name);
  const same = places.find((place) => isSameName(place.name, written));
  if (same) return { accountId: same.accountId, name: written };

  const first = `manual:${written.toLowerCase()}`;
  let accountId = first;
  // A place that was renamed has kept the ID of this name.
  for (let n = 2; places.some((place) => place.accountId === accountId); n++)
    accountId = `${first}:${n}`;
  return { accountId, name: written };
}

/**
 * Throws a `Refusal` with the names of the values. `there`: the place has this asset already.
 * `taken`: the names of the exchanges' accounts.
 */
export function checkBalance(
  place: Place,
  { asset, qty }: Pick<ManualBalance, "asset" | "qty">,
  listing: Listing,
  there: boolean,
  taken: string[],
): void {
  refuseFaults({
    place: ofExchange(place, taken),
    asset: there
      ? `${asset} in ${place.name} is in the list already: change it there`
      : unpriced(asset, listing),
    qty: wrongQuantity(qty),
  });
}

/**
 * Throws a `Refusal` with the names of the values. `place`: under its new name. `held`: the places
 * with something in them; one that is empty is in no list, and its name is free. `taken`: as in
 * `checkBalance`.
 */
export function checkChange(place: Place, qty: Decimal, held: Place[], taken: string[]): void {
  const other = held.find(
    ({ accountId, name }) => accountId !== place.accountId && isSameName(name, place.name),
  );
  refuseFaults({
    place:
      ofExchange(place, taken) ??
      (other ? `${other.name} is another place in the list: use a new name` : null),
    qty: wrongQuantity(qty),
  });
}

function ofExchange({ name }: Place, taken: string[]): string | null {
  const exchange = taken.find((one) => isSameName(one, name));
  return exchange === undefined
    ? null
    : `Balances on ${exchange} come by themselves: name another place`;
}
/** Nothing left is not a balance of zero: it is removed. */
const wrongQuantity = (qty: Decimal): string | null =>
  qty.gt(ZERO) ? null : "Enter a quantity above zero";

/** Nobody tells a value of them: each is counted by the market's price. */
const unvalued = ({ asset, qty }: ManualBalance) => ({ asset, qty, valueUsd: null });

/** Whether `manualReadings` will ask for a price: of USDT alone it does not. */
export const manualNeedPrices = (balances: ManualBalance[]): boolean =>
  needsPrices(balances.map(unvalued));

/**
 * What the manual accounts have, at the market's prices. Null `prices`: it did not answer, the
 * snapshot before tells them, and what is valued by them is stale.
 */
export function manualReadings(
  balances: ManualBalance[],
  prices: Prices | null,
  previous: Snapshot | null,
): Reading[] {
  const lookup = prices ?? pricesOf(previous);
  return [...Map.groupBy(balances, ({ accountId }) => accountId)].map(([accountId, held]) => ({
    accountId,
    positions: held.flatMap((balance) => {
      const stale = prices === null && manualNeedPrices([balance]);
      const positions = positionsOf(accountId, [unvalued(balance)], lookup);
      return positions.map((position) => ({ ...position, stale }));
    }),
  }));
}
