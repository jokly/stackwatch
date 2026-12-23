import { vi } from "vitest";
import recorded from "./transactions.json";

/** An error as Zerion tells it. */
type Failure = { status: number; detail: string; headers: Record<string, string> };
type Answer = object | Failure;
const isFailure = (answer: object): answer is Failure => "detail" in answer;

let asked: Request[] = [];
/** How many times each answer has been asked for. */
let times = new Map<string, number>();

/** What the Worker has asked Zerion for since the last `zerionAnswers`, in order. */
export const askedOfZerion = () => asked;

/** A wallet with no transactions. */
const NONE = { data: [], links: {} };

/**
 * Zerion's answers by the address, in small letters, and by `<address>/transactions`, which has
 * none unless told: of a list one per request, the last one repeats. Goes after `bybitAnswers`,
 * which answers the rest.
 */
export function zerionAnswers(answers: Record<string, Answer | Answer[]>) {
  asked = [];
  times = new Map();
  const others = vi.mocked(fetch).getMockImplementation();
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const request = new Request(input, init);
    const { host, pathname } = new URL(request.url);
    if (host !== "api.zerion.io")
      return others ? others(input, init) : Promise.reject(new Error(`a request to ${host}`));
    const [, , , address = "", kind] = pathname.toLowerCase().split("/");
    const key = kind === "transactions" ? `${address}/transactions` : address;
    const list = [answers[key] ?? (kind === "transactions" ? NONE : [])].flat();
    const before = times.get(key) ?? 0;
    const answer = list[Math.min(before, list.length - 1)];
    asked.push(request);
    times.set(key, before + 1);
    if (!answer) return Promise.reject(new Error(`no recorded answer for ${pathname}`));
    if (!isFailure(answer)) return Promise.resolve(Response.json(answer));
    const { status, detail, headers } = answer;
    return Promise.resolve(
      Response.json({ errors: [{ title: "Error", detail }] }, { status, headers }),
    );
  });
}

export const refused = (
  status: number,
  detail: string,
  headers: Record<string, string> = {},
): Failure => ({ status, detail, headers });
/** Too many free accounts ask from the address of Cloudflare. */
export const CROWDED = refused(429, "Too many free organizations from this IP address");

/** A full page of transactions, the recorded deposit each with a hash of its own, and a next one. */
export const fullPage = (address: string, page: number) => ({
  data: Array.from({ length: 100 }, (_, i) => {
    const [deposit] = recorded.data;
    const hash = `0x${(page * 100 + i).toString(16).padStart(64, "0")}`;
    return { ...deposit, attributes: { ...deposit?.attributes, hash } };
  }),
  links: {
    next: `https://api.zerion.io/v1/wallets/${address}/transactions/?page%5Bafter%5D=${page}`,
  },
});
