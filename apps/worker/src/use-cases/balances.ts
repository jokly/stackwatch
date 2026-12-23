import type { Decimal } from "@stackwatch/core/common/decimal";
import {
  checkBalance,
  checkChange,
  type ManualBalance,
  type Place,
  placeOf,
  spelled,
} from "@stackwatch/core/portfolio/manualBalance";
import type { CoinUseCases } from "./coins.ts";

/** One asset in one place. */
export type BalanceKey = Pick<ManualBalance, "accountId" | "asset">;
type StoredBalance = ManualBalance & { place: string; updatedAt: number };

/** What these use cases need from storage; `db/balances.ts` provides it. */
export type BalanceStore = {
  /** By the place, then by the asset. */
  list(): Promise<StoredBalance[]>;
  /** Also the ones with nothing left in them. */
  places(): Promise<Place[]>;
  /** Makes the place too, when it is new. */
  add(place: Place, balance: Pick<ManualBalance, "asset" | "qty">, now: number): Promise<void>;
  /** The balance and the name of its place, both or none. */
  change(balance: StoredBalance): Promise<void>;
  remove(key: BalanceKey): Promise<boolean>;
};
export type BalanceEntry = { place: string; asset: string; qty: Decimal };
/** `place`: the name, which all the balances there share. Undefined: as it is. */
export type BalanceChange = { place: string | undefined; qty: Decimal | undefined };

const placesIn = (held: StoredBalance[]): Place[] =>
  held.map(({ accountId, place }) => ({ accountId, name: place }));

/**
 * They get into the numbers with the next snapshot: `use-cases/sync.ts`. `taken`: the names of the
 * accounts of the connected exchanges, whose balances come by themselves.
 */
export const balanceUseCases = (
  balances: BalanceStore,
  coins: Pick<CoinUseCases, "listing">,
  taken: string[],
) => ({
  list: () => balances.list(),
  /** Throws a `Refusal`. */
  add: async ({ place: name, asset, qty }: BalanceEntry, now: number): Promise<void> => {
    const [listing, held, places] = await Promise.all([
      coins.listing(asset),
      balances.list(),
      balances.places(),
    ]);
    // An empty place may have the name of one that is in use.
    const place = placeOf(name, [...placesIn(held), ...places]);
    const there = held.some((one) => one.accountId === place.accountId && one.asset === asset);
    checkBalance(place, { asset, qty }, listing, there, taken);
    await balances.add(place, { asset, qty }, now);
  },
  /** Throws a `Refusal`; false when there is no such balance. */
  change: async (key: BalanceKey, to: BalanceChange, now: number): Promise<boolean> => {
    const { accountId, asset } = key;
    const held = await balances.list();
    const old = held.find((one) => one.accountId === accountId && one.asset === asset);
    if (!old) return false;

    const place = spelled(to.place ?? old.place);
    const qty = to.qty ?? old.qty;
    checkChange({ accountId, name: place }, qty, placesIn(held), taken);
    const updatedAt = to.qty ? now : old.updatedAt;
    await balances.change({ accountId, asset, place, qty, updatedAt });
    return true;
  },
  /** False when there is no such balance. */
  remove: (key: BalanceKey): Promise<boolean> => balances.remove(key),
});
export type BalanceUseCases = ReturnType<typeof balanceUseCases>;
