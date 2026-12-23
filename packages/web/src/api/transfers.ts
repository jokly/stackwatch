import { type NewTransfer, Transfers } from "@stackwatch/contract/transfers";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { get, send } from "./client.ts";

export type Transfer = Transfers["transfers"][number];
export type Unmatched = Transfers["unmatched"][number];

/** Newest first. */
export const transfersQuery = queryOptions({
  queryKey: ["transfers"],
  queryFn: () => get("transfers", Transfers),
});

/** A transfer changes the income and the APY: everything is asked for again. */
export function useAddTransfer() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (transfer: NewTransfer) => send("POST", "transfers", transfer),
    onSuccess: () => client.invalidateQueries(),
  });
}

/** After a failure too: it may be deleted already. */
export function useDeleteTransfer() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: Transfer) => send("DELETE", `transfers/${id}`),
    onSettled: () => client.invalidateQueries(),
  });
}

/** Of one found in a wallet's history: it is kept, counted or not. */
export function useCountTransfer() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, counted }: Pick<Transfer, "id" | "counted">) =>
      send("PUT", `transfers/${id}/counted`, { counted }),
    onSettled: () => client.invalidateQueries(),
  });
}

/** A transaction that looks like a transfer, seen: it is asked about no more. */
export function useDismissUnmatched() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: Unmatched) => send("DELETE", `transfers/unmatched/${id}`),
    onSettled: () => client.invalidateQueries({ queryKey: ["transfers"] }),
  });
}
