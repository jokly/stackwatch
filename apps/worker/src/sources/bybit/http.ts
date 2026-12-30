import {
  SourceBlocked,
  SourceBusy,
  SourceError,
  SourceRefused,
} from "@stackwatch/core/sync/source";
import type { TimeWindow } from "@stackwatch/core/trades/tradeHistory";
import ky from "ky";
import { z } from "zod";

/** Bybit's API v5, only what reads. */
export type BybitAccess = { base: string; key: string; secret: string };

/** How long a signed request is good for, in milliseconds. */
const RECV_WINDOW = "10000";

/** What `retCode` means for the user. Not `retMsg`: in a signature error it quotes the key. */
const REFUSALS: Record<number, string> = {
  10002: "the server's clock is off",
  10003: "the API key is not valid on this site (BYBIT_API_BASE)",
  10004: "the signature is wrong: check BYBIT_API_SECRET",
  10005: "the API key has no permission for this",
  10006: "too many requests",
  10009: "not available in this region (BYBIT_API_BASE)",
  10010: "the API key is bound to another IP",
  33004: "the API key has expired",
};

/** Bybit has never had the pair. */
export class UnknownPair extends SourceRefused {
  override name = "UnknownPair";
}
/** The code alone is of anything wrong in a request. Only compared: `retMsg` is never shown. */
const isUnknownPair = (retCode: number, retMsg?: string) =>
  retCode === 10001 && retMsg === "Not supported symbols";

const Answer = z.object({
  retCode: z.number(),
  retMsg: z.string().optional(),
  result: z.unknown(),
});
/** Open to everyone, unless the headers sign it. Throws a `SourceError`. */
export async function ask<T>(
  base: string,
  path: string,
  query: string,
  shape: z.ZodType<T>,
  headers: Record<string, string> = {},
): Promise<T> {
  // A right of the key apart: the user should know what did not come.
  const who = path.startsWith("/v5/earn/") ? "Bybit Earn" : "Bybit";
  const { status, text } = await ky
    .get(`${base}${path}${query && `?${query}`}`, {
      headers,
      timeout: 10_000,
      retry: 0,
      throwHttpErrors: false,
    })
    .then(async (response) => ({ status: response.status, text: await response.text() }))
    .catch(() => {
      throw new SourceError(`${who} did not answer`);
    });
  if (status === 403 && text.includes("block access from your country"))
    throw new SourceBlocked("Bybit refused the country the request came from");

  const answer = Answer.safeParse(json(text));
  if (!answer.success) throw new SourceError(`${who} answered HTTP ${status}`);
  const { retCode, retMsg, result } = answer.data;
  if (retCode === 10006) throw new SourceBusy(`${who}: ${REFUSALS[retCode]} (${retCode})`);
  // A clock that is off is set right soon; the rest stays as it is.
  const Refusal =
    retCode === 10002 ? SourceError : isUnknownPair(retCode, retMsg) ? UnknownPair : SourceRefused;
  if (retCode !== 0)
    throw new Refusal(`${who}: ${REFUSALS[retCode] ?? "the request was refused"} (${retCode})`);

  const data = shape.safeParse(result);
  if (data.success) return data.data;
  // Where, not what: the answer holds the user's trades.
  const where = data.error.issues[0]?.path.join(".");
  throw new SourceRefused(`Bybit's answer to ${path} has another shape: ${where}`);
}

/** The requests of an account, signed with its key. */
export function signedApi(access: BybitAccess) {
  /** What belongs to the account. */
  async function get<T>(path: string, query: string, shape: z.ZodType<T>): Promise<T> {
    if (!access.key || !access.secret)
      throw new SourceError("BYBIT_API_KEY and BYBIT_API_SECRET have to be set together");
    return ask(access.base, path, query, shape, await signed(access, query));
  }

  /** Every page of a window. A cursor may come with the last one too: the next is empty then. */
  async function pages<Row>(
    path: string,
    query: string,
    { from, to }: TimeWindow,
    limit: number,
    shape: z.ZodType<{ list: Row[]; nextPageCursor?: string | null | undefined }>,
    /** A page shorter than `limit` is the last: the cursor that comes with it costs a request. */
    shortIsLast = false,
  ): Promise<Row[]> {
    const rows: Row[] = [];
    let cursor = "";
    do {
      const page = await get(
        path,
        // The cursor comes already encoded.
        `${query && `${query}&`}startTime=${from}&endTime=${to}&limit=${limit}${cursor && `&cursor=${cursor}`}`,
        shape,
      );
      rows.push(...page.list);
      const last = page.list.length === 0 || (shortIsLast && page.list.length < limit);
      cursor = last ? "" : (page.nextPageCursor ?? "");
    } while (cursor);
    return rows;
  }

  return { get, pages };
}

async function signed({ key, secret }: BybitAccess, query: string) {
  const timestamp = String(Date.now());
  const encoder = new TextEncoder();
  const hmac = { name: "HMAC", hash: "SHA-256" };
  const signature = await crypto.subtle.sign(
    "HMAC",
    await crypto.subtle.importKey("raw", encoder.encode(secret), hmac, false, ["sign"]),
    encoder.encode(timestamp + key + RECV_WINDOW + query),
  );
  return {
    "X-BAPI-API-KEY": key,
    "X-BAPI-TIMESTAMP": timestamp,
    "X-BAPI-RECV-WINDOW": RECV_WINDOW,
    "X-BAPI-SIGN": new Uint8Array(signature).toHex(),
  };
}

function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
