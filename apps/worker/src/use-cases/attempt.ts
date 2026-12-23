import { SourceError } from "@stackwatch/core/sync/source";
import { BROKE } from "./log.ts";

export type Outcome<T> = { data: T; error: null } | { data: null; error: SourceError };

/** Only what a source says of itself is caught: anything else is a bug. */
export async function attempt<T>(work: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return { data: await work(), error: null };
  } catch (error) {
    if (error instanceof SourceError) return { data: null, error };
    throw error;
  }
}

/**
 * For what an exchange or the source of the wallets does by itself: a bug in its code is its own
 * failure, a `SourceError`, and the others go on. The log has where it broke, not the message, which
 * may quote the source's answer.
 */
export async function bySource<T>(source: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof SourceError) throw error;
    const { name, stack = "" } = error instanceof Error ? error : new Error("Not an error");
    const where = stack.split("\n").filter((line) => /^\s+at /.test(line));
    console.error([`${source} broke: ${name}`, ...where].join("\n"));
    throw new SourceError(BROKE);
  }
}

/** Both: `attempt` of work done `bySource`. */
export const attemptOf = <T>(source: string, work: () => Promise<T>): Promise<Outcome<T>> =>
  attempt(() => bySource(source, work));
