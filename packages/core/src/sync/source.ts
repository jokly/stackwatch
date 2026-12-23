/**
 * How the last sync of a source went. The last error is kept after a later success too. Manual
 * records have no sync.
 */
export type SourceSync = {
  /** The ID of an exchange or of the source of the wallets, or `prices`. */
  source: string;
  lastOkAt: number | null;
  lastError: string | null;
  lastErrorAt: number | null;
};

/**
 * The error that still stands: no sync has succeeded after it. At the same time is not after: the
 * snapshot of an exchange went well, and then its history failed.
 */
export function standingError(sync: SourceSync): { message: string; at: number } | null {
  if (sync.lastError === null || sync.lastErrorAt === null) return null;
  if (sync.lastOkAt !== null && sync.lastOkAt > sync.lastErrorAt) return null;
  return { message: sync.lastError, at: sync.lastErrorAt };
}

/** A source did not give its data. The message is shown to the user: no keys, no answers. */
export class SourceError extends Error {
  override name = "SourceError";
}
/** The source refused the place the request came from: another call may come from a better one. */
export class SourceBlocked extends SourceError {
  override name = "SourceBlocked";
}
/** The source asked to come later: the next sync asks again, which is no failure. */
export class SourceBusy extends SourceError {
  override name = "SourceBusy";
}
/**
 * The source answered, and asking again soon changes nothing: it refused, by its rules or the key's
 * rights, or its answer cannot be read.
 */
export class SourceRefused extends SourceError {
  override name = "SourceRefused";
}
