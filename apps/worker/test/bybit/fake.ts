import { afterEach, beforeEach, vi } from "vitest";
import apiKey from "./apiKey.json";

/** What a contract with 18 digits after the point answers `convertToAssets` of one share. */
export function rateOf(rate: string) {
  const [whole = "", part = ""] = rate.split(".");
  const word = BigInt(whole + part.padEnd(18, "0")).toString(16);
  return { jsonrpc: "2.0", id: 1, result: `0x${word.padStart(64, "0")}` };
}

const NOTHING = {
  key: apiKey,
  trades: { retCode: 0, result: { list: [] } },
  unified: { retCode: 0, result: { list: [] } },
  funding: { retCode: 0, result: { balance: [] } },
  tickers: { retCode: 0, result: { list: [] } },
  earn: { retCode: 0, result: { list: [] } },
  earnOnChain: { retCode: 0, result: { list: [] } },
  yields: { retCode: 0, result: { list: [] } },
  yieldsOnChain: { retCode: 0, result: { list: [] } },
  interest: { retCode: 0, result: { list: [] } },
  deposits: { retCode: 0, result: { rows: [] } },
  internalDeposits: { retCode: 0, result: { rows: [] } },
  withdrawals: { retCode: 0, result: { rows: [] } },
  coinInfo: { retCode: 0, result: { rows: [] } },
  /** Not Bybit's: the prices of the coins off its spot. */
  defillama: { coins: {} },
  /** Not Bybit's either: a share of sUSDS is worth 1.12 USDS. */
  ethereum: rateOf("1.12"),
};
type Endpoint = keyof typeof NOTHING;
const PATHS: Record<string, Endpoint> = {
  "/v5/user/query-api": "key",
  "/v5/execution/list": "trades",
  "/v5/account/wallet-balance": "unified",
  "/v5/asset/transfer/query-account-coins-balance": "funding",
  "/v5/market/tickers": "tickers",
  "/v5/earn/position?FlexibleSaving": "earn",
  "/v5/earn/position?OnChain": "earnOnChain",
  "/v5/earn/yield?FlexibleSaving": "yields",
  "/v5/earn/yield?OnChain": "yieldsOnChain",
  "/v5/account/transaction-log": "interest",
  "/v5/asset/deposit/query-record": "deposits",
  "/v5/asset/deposit/query-internal-record": "internalDeposits",
  "/v5/asset/withdraw/query-record": "withdrawals",
  "/v5/asset/coin/query-info": "coinInfo",
};
function endpointOf(request: Request): Endpoint | undefined {
  const { host, pathname, searchParams } = new URL(request.url);
  if (host === "coins.llama.fi") return "defillama";
  if (host === "eth.drpc.org") return "ethereum";
  return PATHS[pathname] ?? PATHS[`${pathname}?${searchParams.get("category")}`];
}

/** An object is JSON. */
type Page = { status: number; text: string };
type Answer = object | Page;
const isPage = (answer: object): answer is Page => "text" in answer;

/** Bybit refuses a country. */
export const COUNTRY_BLOCK: Page = {
  status: 403,
  text: "{\n    error:The Amazon CloudFront distribution is configured to block access from your country\n}",
};

let asked: Request[] = [];
beforeEach(() => {
  asked = [];
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** What the Worker has asked for since the last `bybitAnswers`, in order. */
export const askedFor = (endpoint: Endpoint) =>
  asked.filter((request) => endpointOf(request) === endpoint);
/** Without the check of the key, which goes before each sync. */
export const askedInAll = () => asked.length - askedFor("key").length;

/**
 * Bybit's answers: of a list one per request, the last one repeats. By default the key is good
 * and there is nothing else.
 */
export function bybitAnswers(answers: Partial<Record<Endpoint, Answer | Answer[]>>) {
  asked = [];
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const request = new Request(input, init);
    const endpoint = endpointOf(request);
    if (!endpoint) throw new Error(`no recorded answer for ${request.url}`);
    const list = [answers[endpoint] ?? NOTHING[endpoint]].flat();
    const answer = list[Math.min(askedFor(endpoint).length, list.length - 1)] ?? NOTHING[endpoint];
    asked.push(request);
    return Promise.resolve(
      isPage(answer) ? new Response(answer.text, { status: answer.status }) : Response.json(answer),
    );
  });
}
/** Every request gets this one, but the check of the key. */
export const bybitAnswersAll = (answer: Answer) =>
  bybitAnswers({
    trades: answer,
    unified: answer,
    funding: answer,
    tickers: answer,
    earn: answer,
    earnOnChain: answer,
    yields: answer,
    yieldsOnChain: answer,
    interest: answer,
    deposits: answer,
    internalDeposits: answer,
    withdrawals: answer,
  });
