import { type NewWallet, Wallets } from "@stackwatch/contract/wallets";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { get, send } from "./client.ts";

export type Wallet = Wallets["wallets"][number];

export const walletsQuery = queryOptions({
  queryKey: ["wallets"],
  queryFn: () => get("wallets", Wallets),
});

export type WalletChange = { add: NewWallet } | { disconnect: Wallet };

const sendChange = (change: WalletChange): Promise<void> =>
  "add" in change
    ? send("POST", "wallets", change.add)
    : send("DELETE", `wallets/${encodeURIComponent(change.disconnect.accountId)}`);

/** As `useChangeBalance`: the numbers change with the next snapshot, which the screen takes. */
export function useChangeWallet() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: sendChange,
    onSettled: () => client.invalidateQueries({ queryKey: walletsQuery.queryKey }),
  });
}
