import { CHAINS } from "@stackwatch/core/assets/chain";
import { DAY } from "./portfolio.ts";
import { priceOf, TRADED } from "./prices.ts";
import { savingsPrice } from "./wallet.ts";

const HOUR = 3_600_000;
/** By Bybit's names. */
const INTERVALS: Record<string, number> = { "60": HOUR, "240": 4 * HOUR, D: DAY, W: 7 * DAY };
/** By DefiLlama's. */
const PERIODS: Record<string, number> = { "1h": HOUR, "4h": 4 * HOUR, "1d": DAY, "1w": 7 * DAY };
/** A week of Bybit begins on Monday, and the first day of 1970 was a Thursday. */
const MONDAY = 4 * DAY;
/** The coins of the demo have been traded for so long before its first day. */
const BEFORE = 200 * DAY;

/** The candles of Bybit's spot as it would answer, by the prices the trades of the demo are made at. */
export function candlesOf(asked: URLSearchParams, now: number, start: number) {
  const asset = asked.get("symbol")?.replace(/USDT$/, "") ?? "";
  if (!TRADED.includes(asset))
    return { retCode: 10001, retMsg: "Not supported symbols", result: {} };
  const step = INTERVALS[asked.get("interval") ?? ""] ?? DAY;
  const shift = step === 7 * DAY ? MONDAY : 0;
  const from = Math.max(Number(asked.get("start")), start - BEFORE);
  const list: string[][] = [];
  for (let at = Math.floor((from - shift) / step) * step + shift; at <= now; at += step) {
    const prices = Array.from({ length: 7 }, (_, i) =>
      priceOf(asset, Math.min(now, at + (step * i) / 6), start),
    );
    const sorted = prices.toSorted((a, b) => Number(a) - Number(b));
    list.unshift([at, prices[0], sorted.at(-1), sorted[0], prices.at(-1)].map(String));
  }
  return { retCode: 0, result: { list } };
}

/** DefiLlama's line of a dollar, of which the demo has only USDT and sUSDS off Bybit's spot. */
export function lineOf(key: string, asked: URLSearchParams, start: number) {
  const [chain = "", contract = ""] = key.split(":");
  const asset = Object.entries(CHAINS).find(([id]) => id === chain)?.[1].contracts[contract];
  if (asset !== "USDT" && asset !== "sUSDS") return { coins: {} };
  const step = PERIODS[asked.get("period") ?? ""] ?? DAY;
  const end = Number(asked.get("end")) * 1000;
  const prices = Array.from({ length: Number(asked.get("span")) }, (_, i) => end - i * step)
    .filter((at) => at >= start - BEFORE)
    .toReversed()
    .map((at) => ({
      timestamp: Math.floor(at / 1000),
      price: asset === "USDT" ? 1 : Number(savingsPrice(at, start)),
    }));
  return { coins: { [key]: { prices } } };
}
