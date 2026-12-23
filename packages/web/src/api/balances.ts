import {
  type ChangedBalance,
  ManualBalances,
  type NewBalance,
} from "@stackwatch/contract/balances";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { get, send } from "./client.ts";

export type Balance = ManualBalances["balances"][number];

export const balancesQuery = queryOptions({
  queryKey: ["balances"],
  queryFn: () => get("balances", ManualBalances),
});

const pathOf = ({ accountId, asset }: Balance) =>
  `balances/${encodeURIComponent(accountId)}/${encodeURIComponent(asset)}`;

export type BalanceChange =
  | { add: NewBalance }
  | { change: Balance; to: ChangedBalance }
  | { remove: Balance };

function sendChange(change: BalanceChange): Promise<void> {
  if ("add" in change) return send("POST", "balances", change.add);
  if ("change" in change) return send("PUT", pathOf(change.change), change.to);
  return send("DELETE", pathOf(change.remove));
}

/**
 * Only the list is asked for again: the numbers change with the next snapshot, which the screen
 * takes. After a failure too: the balance may be gone already.
 */
export function useChangeBalance() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: sendChange,
    onSettled: () => client.invalidateQueries({ queryKey: balancesQuery.queryKey }),
  });
}
