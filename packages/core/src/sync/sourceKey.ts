const DAY = 24 * 3_600_000;
/** Time enough to make a new key: some live three months. */
const SOON = 14 * DAY;

/** What a source says about the API key itself, not the key. */
export type SourceKey = {
  /** The ID of the exchange. */
  source: string;
  checkedAt: number;
  /** Null: it has no end. */
  expiresAt: number | null;
  /** False: it can also trade or withdraw, which stackwatch never needs. */
  readOnly: boolean;
};

export type KeyTerm = "valid" | "expiring" | "expired";

export function keyTerm(expiresAt: number | null, now: number): KeyTerm {
  if (expiresAt === null || expiresAt - now > SOON) return "valid";
  return expiresAt > now ? "expiring" : "expired";
}

/**
 * A sync that went well after the key's end used another key: what is known is of the old one. A
 * new key is asked about at the next sync, and that check may fail.
 */
export const isReplaced = ({ expiresAt }: SourceKey, lastOkAt: number | null): boolean =>
  expiresAt !== null && lastOkAt !== null && lastOkAt > expiresAt;
