import { Capital, type CapitalAccountName, type CapitalEntry } from "@stackwatch/contract/capital";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { get, send } from "./client.ts";

export type CapitalRecord = Capital["records"][number];
export type CapitalAccount = Capital["accounts"][number];

export const capitalQuery = queryOptions({
  queryKey: ["capital"],
  queryFn: () => get("capital", Capital),
});

/** A day of this browser's calendar, with its midnights: the server does not know its time zone. */
export function calendarTimes(day: string): Pick<CapitalEntry, "day" | "from" | "to"> {
  // Not 24 hours: where the clocks change a day is longer or shorter, and may have no midnight.
  const to = new Date(`${day}T12:00`);
  to.setDate(to.getDate() + 1);
  to.setHours(0);
  return { day, from: Date.parse(`${day}T00:00`), to: to.getTime() };
}

export type CapitalEdit =
  | { addRecord: CapitalEntry }
  | { changeRecord: CapitalRecord; to: CapitalEntry }
  | { deleteRecord: CapitalRecord }
  | { addAccount: CapitalAccountName }
  | { renameAccount: CapitalAccount; to: CapitalAccountName }
  | { deleteAccount: CapitalAccount };

function sendEdit(edit: CapitalEdit): Promise<void> {
  if ("addRecord" in edit) return send("POST", "capital/records", edit.addRecord);
  if ("changeRecord" in edit)
    return send("PUT", `capital/records/${edit.changeRecord.id}`, edit.to);
  if ("deleteRecord" in edit) return send("DELETE", `capital/records/${edit.deleteRecord.id}`);
  if ("addAccount" in edit) return send("POST", "capital/accounts", edit.addAccount);
  if ("renameAccount" in edit)
    return send("PUT", `capital/accounts/${edit.renameAccount.id}`, edit.to);
  return send("DELETE", `capital/accounts/${edit.deleteAccount.id}`);
}

/** Every number may change with one record. After a failure too: it may be gone already. */
export function useEditCapital() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: sendEdit,
    onSettled: () => client.invalidateQueries({ queryKey: capitalQuery.queryKey }),
  });
}
