import { historyPath, SYNC_CALLS, Synced, syncPath } from "@stackwatch/contract/sync";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { post, send, ServerError } from "./client.ts";

const KEY = ["sync"];

/** Calls again while a source refuses the place the server runs in, as the hourly sync does. */
async function untilAnswered<T>(ask: (call: number) => Promise<T>): Promise<T> {
  for (let call = 1; ; call++) {
    try {
      return await ask(call);
    } catch (error) {
      const callAgain = error instanceof ServerError && error.status === 503;
      if (!callAgain || call >= SYNC_CALLS) throw error;
    }
  }
}

async function sync(): Promise<void> {
  const { exchanges } = await untilAnswered((call) => post(syncPath(call), Synced));
  // The snapshot is there whatever these say: the status has why a history failed, and the cron does
  // the rest within the hour.
  for (let exchange = 0; exchange < exchanges; exchange++)
    await untilAnswered((call) => send("POST", historyPath(exchange, call))).catch(() => undefined);
  // The new snapshot on the charts.
  await send("POST", "snapshots/count").catch(() => undefined);
}

/**
 * Takes a snapshot now. It is done when the screen has the new numbers; `onError` is told at once,
 * also when the screen with the button is gone.
 */
export function useSync(onError: (error: Error) => void) {
  const client = useQueryClient();
  return useMutation({
    mutationKey: KEY,
    mutationFn: sync,
    onError,
    // Everything comes from a sync. After a failed one too: the status has its error.
    onSettled: () => client.invalidateQueries(),
  });
}

/** Whichever button has started it. */
export const useIsSyncing = () => useIsMutating({ mutationKey: KEY }) > 0;
