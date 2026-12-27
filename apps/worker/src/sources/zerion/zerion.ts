import { decimal } from "@stackwatch/core/common/decimal";
import type { PositionType } from "@stackwatch/core/portfolio/position";
import { SourceError } from "@stackwatch/core/sync/source";
import type { Chain } from "@stackwatch/core/assets/chain";
import type { HeldToken } from "@stackwatch/core/wallets/wallet";
import type { WalletTransaction } from "@stackwatch/core/wallets/walletTransfer";
import ky, { HTTPError } from "ky";
import { z } from "zod";
import type { WalletSource } from "../../use-cases/walletSource.ts";

const API = "https://api.zerion.io";

/** What Zerion calls each chain. */
const NAMES: Record<Chain, string> = { ethereum: "ethereum", base: "base" };
const BY_NAME = new Map(Object.entries(NAMES).map(([chain, name]) => [name, chain as Chain]));

const number = z.union([z.number(), z.string()]).transform((value, ctx) => {
  try {
    return decimal(String(value));
  } catch {
    ctx.addIssue("Not a decimal number");
    return z.NEVER;
  }
});
/** A token and its contract on each chain: of most there are dozens. */
const Contracts = z.array(z.object({ chain_id: z.string(), address: z.string().nullish() }));
/** Only what is needed: with its icons and descriptions a position takes 8 KB. */
const Positions = z.object({
  data: z.array(
    z.object({
      attributes: z.object({
        /** `deposit`, `loan`, `locked`, `staked`, `reward`, `wallet`, `investment` or none. */
        position_type: z.string().nullish(),
        protocol: z.string().nullish(),
        /** Above zero for a loan too, as the value. */
        quantity: z.object({ numeric: number }),
        value: number.nullish(),
        price: number.nullish(),
        fungible_info: z.object({
          symbol: z.string(),
          flags: z.object({ verified: z.boolean() }),
          implementations: Contracts,
        }),
        flags: z.object({ displayable: z.boolean() }),
        /** The share token the wallet has got for a deposit. */
        receipt: z
          .object({
            fungible_info: z
              .object({ name: z.string().nullish(), implementations: Contracts })
              .nullish(),
          })
          .nullish(),
      }),
      relationships: z.object({
        chain: z.object({ data: z.object({ id: z.string() }) }),
      }),
    }),
  ),
});
type Answer = z.infer<typeof Positions>;
type Attributes = Answer["data"][number]["attributes"];
const Errors = z.object({ errors: z.array(z.object({ detail: z.string() })).min(1) });

/** The transactions of a wallet, of which only what moved is needed. */
const Transactions = z.object({
  data: z.array(
    z.object({
      attributes: z.object({
        operation_type: z.string(),
        hash: z.string().toLowerCase(),
        /** None, it may be, while it waits. */
        mined_at: z.iso
          .datetime({ offset: true })
          .nullish()
          .transform((at) => (at ? Date.parse(at) : null)),
        /** `confirmed`, `failed` or `pending`. */
        status: z.string(),
        transfers: z.array(
          z.object({
            /** None for what is not a coin. */
            fungible_info: z.object({ implementations: Contracts }).nullish(),
            /** `in`, `out` or `self`. */
            direction: z.string(),
            quantity: z.object({ numeric: number }),
          }),
        ),
      }),
      relationships: z.object({
        chain: z.object({ data: z.object({ id: z.string() }) }),
      }),
    }),
  ),
  links: z.object({ next: z.string().nullish() }),
});
type Transaction = z.infer<typeof Transactions>["data"][number];

/** So many requests a second are allowed. */
const A_SECOND = 3;
/** Of 100 transactions each, in one window. */
const MOST_PAGES = 3;

/** Zerion's API: the positions of a wallet and its transactions. */
export function zerion(env: Partial<Env>): Required<WalletSource> {
  const { ZERION_API_KEY: key = "" } = env;
  /** When each request goes: no more than `A_SECOND` within a second. */
  const sent: number[] = [];
  const turn = async () => {
    const earlier = sent.at(-A_SECOND);
    const wait = earlier === undefined ? 0 : Math.max(earlier + 1000 - Date.now(), 0);
    sent.push(Date.now() + wait);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  };
  return {
    id: "zerion",
    name: "Zerion",
    missing: key
      ? null
      : "ZERION_API_KEY is not set. Get a free key on dashboard.zerion.io and put it into the Worker's secrets.",
    tokens: async (address) => {
      const answer = await ask(`${API}/v1/wallets/${address}/positions/`, {
        "filter[positions]": "no_filter",
        "filter[chain_ids]": Object.values(NAMES).join(","),
        "filter[trash]": "only_non_trash",
        currency: "usd",
      });
      return held(parsed(Positions, answer));
    },
    transactions: async (address, { from, to }) => {
      let url = `${API}/v1/wallets/${address}/transactions/`;
      let query: Record<string, string> | undefined = {
        "filter[chain_ids]": Object.values(NAMES).join(","),
        "filter[asset_types]": "fungible",
        "filter[trash]": "only_non_trash",
        "filter[min_mined_at]": String(from),
        "filter[max_mined_at]": String(to),
        "page[size]": "100",
      };
      const found: WalletTransaction[] = [];
      // A page that is not full has a next one too, which is empty: that one is not counted.
      for (let pages = 0; ; pages++) {
        const { data, links }: z.infer<typeof Transactions> = parsed(
          Transactions,
          await ask(url, query),
        );
        if (data.length === 0) return found;
        if (pages === MOST_PAGES) return null;
        found.push(...data.flatMap(transactionOf));
        if (!links.next) return found;
        // The key goes to Zerion only.
        const next = URL.parse(links.next, API);
        if (next?.origin !== API) throw new SourceError("Zerion sent a strange link");
        [url, query] = [next.href, undefined];
      }
    },
  };

  async function ask(url: string, searchParams?: Record<string, string>): Promise<unknown> {
    await turn();
    return ky
      .get(url, {
        searchParams,
        headers: { Authorization: `Basic ${btoa(`${key}:`)}` },
        timeout: 10_000,
        // A wallet it has not seen yet is prepared first.
        retry: {
          limit: 1,
          statusCodes: [503],
          afterStatusCodes: [503],
          maxRetryAfter: 10_000,
        },
      })
      .json()
      .catch((error: unknown) => {
        throw new SourceError(failureOf(error));
      });
  }
}

function parsed<T>(shape: z.ZodType<T>, answer: unknown): T {
  const checked = shape.safeParse(answer);
  if (checked.success) return checked.data;
  // Where, not what: the answer holds the user's money.
  const where = checked.error.issues[0]?.path.join(".");
  throw new SourceError(`Zerion's answer has another shape: ${where}`);
}

function failureOf(error: unknown): string {
  if (!(error instanceof HTTPError)) return "Zerion did not answer";
  const { status } = error.response;
  if (status === 401) return "Zerion: the API key is not valid: check ZERION_API_KEY";
  if (status === 503) return "Zerion is not ready with this address yet: the next sync asks again";
  if (status !== 429) return `Zerion answered HTTP ${status}`;
  const detail = Errors.safeParse(error.data).data?.errors[0]?.detail;
  return detail?.startsWith("Too many free organizations")
    ? "Zerion refuses the address of Cloudflare, which many free accounts share: write to api@zerion.io and ask to lift the limit of organizations per IP address for yours"
    : "Zerion: too many requests. If it does not pass in a day, look at the limits on dashboard.zerion.io";
}

/**
 * Each token once. `displayable: false` is what Zerion itself leaves out of the total. Yet the
 * share token of a deposit may come as a coin of the wallet too, displayable: the deposit names it
 * as its receipt.
 */
function held({ data }: Answer): HeldToken[] {
  const shown = data.flatMap(({ attributes, relationships }) => {
    const chain = BY_NAME.get(relationships.chain.data.id);
    return chain && attributes.flags.displayable
      ? [{ chain, type: typeOf(attributes), attributes }]
      : [];
  });
  const receipts = new Set(
    shown.flatMap(({ chain, attributes: { receipt } }) => {
      const contract = contractOn(chain, receipt?.fungible_info?.implementations ?? []);
      return contract ? [`${chain} ${contract}`] : [];
    }),
  );
  return shown.flatMap(({ chain, type, attributes }) => {
    const { symbol, flags, implementations } = attributes.fungible_info;
    const contract = contractOn(chain, implementations);
    if (type === "wallet" && receipts.has(`${chain} ${contract}`)) return [];
    return {
      chain,
      contract,
      symbol,
      verified: flags.verified && contract !== undefined,
      type,
      protocol: type === "wallet" ? null : (attributes.protocol ?? "Unknown protocol"),
      qty: attributes.quantity.numeric,
      valueUsd: attributes.value ?? null,
      priceUsd: attributes.price ?? null,
      receipt: contractOn(chain, attributes.receipt?.fungible_info?.implementations ?? []) ?? null,
      receiptName: attributes.receipt?.fungible_info?.name ?? null,
    };
  });
}

/** What is in a protocol, staked, locked or lent, is a deposit. */
function typeOf({ position_type: type, protocol }: Attributes): PositionType {
  if (type === "loan" || type === "reward") return type;
  return type === "wallet" || (!type && !protocol) ? "wallet" : "deposit";
}

/** A coin sent to oneself, `self`, has not moved. One not mined yet comes again when it is. */
const WAYS = ["in", "out"] as const;
const HASH = /^0x[0-9a-f]{64}$/;

function transactionOf({ attributes, relationships }: Transaction): WalletTransaction[] {
  const chain = BY_NAME.get(relationships.chain.data.id);
  if (!chain) return [];
  const moved = attributes.transfers.flatMap(({ fungible_info: coin, direction, quantity }) => {
    const contract = coin ? contractOn(chain, coin.implementations) : undefined;
    const way = WAYS.find((one) => one === direction);
    return contract !== undefined && way
      ? [{ contract, direction: way, qty: quantity.numeric }]
      : [];
  });
  const { hash, mined_at: at, operation_type: kind, status } = attributes;
  // The hash goes into a link; one that is not a hash leaves the transaction out, not the page.
  if (at === null || !HASH.test(hash)) return [];
  return [{ chain, hash, at, kind, confirmed: status === "confirmed", moved }];
}

/**
 * Null for the chain's own coin, which transactions give as an empty address; undefined when the
 * token says nothing of this chain.
 */
function contractOn(chain: Chain, contracts: z.infer<typeof Contracts>): string | null | undefined {
  const here = contracts.find(({ chain_id: id }) => id === NAMES[chain]);
  return here && (here.address?.toLowerCase() || null);
}
