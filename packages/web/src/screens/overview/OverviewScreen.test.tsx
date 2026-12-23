import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { open } from "../../../test/open.tsx";

const at = (day: number, hour: number) => Date.UTC(2026, 11, day, hour, 5);
const part = (valueUsd: string, share: string | null, stale = false) => ({
  valueUsd,
  share,
  stale,
});
const BYBIT = { id: "bybit", name: "Bybit" };
const NO_DOUBTS = {
  startPartial: false,
  tradesLoading: false,
  interestLate: false,
  unpriced: [] as string[],
  differing: [] as string[],
  untold: [] as string[],
};
const PORTFOLIO = {
  totalUsd: "10000",
  earned: {
    "24h": { usd: "312.2", ratio: "0.0322", doubts: NO_DOUBTS },
    "7d": { usd: "-900", ratio: "-0.0826", doubts: NO_DOUBTS },
    "30d": null,
  },
  earned24hParts: [
    { asset: "SOL", protocol: null, usd: "320" },
    { asset: "BTC", protocol: null, usd: "-10" },
    { asset: "USDC", protocol: "Aave", usd: "2.2" },
  ],
  historyComplete: true,
  pnl: {
    totalUsd: "1500.5",
    realizedUsd: "1800.5",
    unrealizedUsd: "-300",
    investedUsd: "4800",
    unpriced: [] as string[],
    differing: [] as string[],
  },
  byKind: [
    { kind: "coins", ...part("11500", "1.15") },
    { kind: "debts", ...part("-1500", "-0.15") },
  ],
  byAsset: [
    { asset: "SOL", ...part("11500", "1.15") },
    { asset: "USDT", ...part("-1500", "-0.15") },
  ],
  otherAssets: null as object | null,
  byAccount: [
    { account: BYBIT, loan: false, ...part("11000", "1.1") },
    { account: BYBIT, loan: true, ...part("-1500", "-0.15") },
    { account: { id: "cash", name: "Cash" }, loan: false, ...part("500", "0.05") },
  ],
  unpriced: [] as string[],
};
/** Of all the time: only what "Overview" shows of it. */
const allTime = (income: object | null) => ({
  stables: { totalUsd: "0", depositsUsd: "0", idleUsd: "0", income, deposits: [] },
});
const INCOME = { usd: "84.12", apy: null, days: 290, since: Date.UTC(2026, 2, 3, 12) };
const line = (...totals: string[]) => ({
  points: totals.map((totalUsd, i) => ({ takenAt: at(15, 10 + i), totalUsd, status: "ok" })),
});
const pnlOf = (totalUsd: string, realizedUsd: string) => ({
  totalUsd,
  realizedUsd,
  unrealizedUsd: String(Number(totalUsd) - Number(realizedUsd)),
});
const KINDS = { coins: "1.15", idle: "0.05", deposits: "0", debts: "-0.2" };
/** The PnL and the kinds at the points of `line`; null: not counted yet. */
const sums = (...points: [ReturnType<typeof pnlOf> | null, typeof KINDS | null][]) => ({
  points: points.map(([pnl, kinds], i) => ({ takenAt: at(15, 10 + i), status: "ok", pnl, kinds })),
});
const answers = (more: object = {}, portfolio: object | null = PORTFOLIO) => ({
  portfolio: { portfolio },
  "portfolio/history?period=1W": line("9000", "10000"),
  "portfolio/history?period=1Y": line("4000", "7000"),
  "portfolio/sums?period=1W": sums(
    [pnlOf("-200", "100"), KINDS],
    [pnlOf("1500.5", "1800.5"), KINDS],
  ),
  "snapshots/latest": { snapshot: portfolio && { takenAt: Date.now(), status: "ok" } },
  "stables?period=All": allTime(INCOME),
  status: { sources: [] },
  ...more,
});

const parts = async (name: string) =>
  within(await screen.findByRole("list", { name }))
    .getAllByRole("listitem")
    .map((row) => row.textContent);
const rows = async (name: string) =>
  within(await screen.findByRole("table", { name }))
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent);
const change = (label: string) => screen.getByText(label).parentElement?.textContent;
const chartSays = async () =>
  (await screen.findByRole("slider", { name: "Portfolio value" })).getAttribute("aria-valuetext");

it("shows the total, what was earned and what it consists of, the loans below zero", async () => {
  open("/", answers());
  expect(await screen.findByText("10,000")).toBeTruthy();
  expect(change("Earned 24h")).toBe("Earned 24h+$312.20+3.22%");
  expect(change("Earned 7d")).toBe("Earned 7d−$900.00−8.26%");
  expect(change("Earned 30d")).toBe("Earned 30d—No data");
  expect(change("Total PnL")).toBe("Total PnL+$1,500.50All time");
  expect(change("Realized")).toBe("Realized+$1,800.50Coins sold");
  expect(change("Unrealized")).toBe("Unrealized−$300.00Coins held");
  expect(change("Invested")).toBe("Invested$4,800.00Coins held");
  expect(await screen.findByText("Since Mar 3, 2026")).toBeTruthy();
  expect(change("Stablecoin income")).toBe("Stablecoin income+$84.12Since Mar 3, 2026");
  expect(await rows("Earned 24h by asset")).toEqual([
    "SSOL+$320.00",
    "BBTC−$10.00",
    "UUSDCAave+$2.20",
  ]);
  expect(await parts("Allocation by kind")).toEqual([
    "Coins$11,500.00115.0%",
    "Debts−$1,500.00−15.0%",
  ]);
  expect(await parts("Allocation by asset")).toEqual([
    "SOL$11,500.00115.0%",
    "USDT, loan−$1,500.00−15.0%",
  ]);
  expect(await parts("Allocation by place")).toEqual([
    "Bybit$11,000.00110.0%",
    "Cash$500.005.0%",
    "Bybit, loan−$1,500.00−15.0%",
  ]);
  expect(
    screen.queryByText(/not in the total|not in unrealized|differ from|not complete/),
  ).toBeNull();
});

it("hides every amount on this device until it is asked to show them, but not the percents", async () => {
  open("/", answers());
  await userEvent.click(await screen.findByRole("button", { name: "Hide amounts" }));
  await screen.findByRole("button", { name: "Show amounts" });
  expect(screen.queryByText("10,000")).toBeNull();
  expect(change("Earned 24h")).toBe("Earned 24h+$****+3.22%");
  expect(change("Unrealized")).toBe("Unrealized−$****Coins held");
  expect(await parts("Allocation by asset")).toEqual(["SOL$****115.0%", "USDT, loan−$****−15.0%"]);
  expect(await parts("Allocation by kind")).toEqual(["Coins$****115.0%", "Debts−$****−15.0%"]);
  expect(await rows("Earned 24h by asset")).toEqual([
    "SSOL+$****",
    "BBTC−$****",
    "UUSDCAave+$****",
  ]);
  expect(await chartSays()).toContain("$****");

  cleanup();
  open("/", answers());
  await userEvent.click(await screen.findByRole("button", { name: "Show amounts" }));
  expect(await screen.findByText("10,000")).toBeTruthy();
});

const about = (length: string) => ({ name: `About what was earned in ${length}` });

it("says why what was earned may be wrong, and only there", async () => {
  const late = { usd: "0", ratio: "0", doubts: { ...NO_DOUBTS, interestLate: true } };
  const unknown = {
    usd: null,
    ratio: null,
    doubts: { ...NO_DOUBTS, startPartial: true, unpriced: ["GIFT", "OLD"] },
  };
  const earned = { ...PORTFOLIO.earned, "24h": late, "30d": unknown };
  open("/", answers({}, { ...PORTFOLIO, earned }));
  expect(await screen.findByText("Not known")).toBeTruthy();
  expect(change("Earned 30d")).toBe("Earned 30d—Not known");
  expect(screen.queryByRole("button", about("7 days"))).toBeNull();

  await userEvent.click(screen.getByRole("button", about("30 days")));
  expect(await screen.findByText("No price at the start or now: GIFT, OLD.")).toBeTruthy();
  expect(screen.getByText(/A source did not answer for the snapshot/)).toBeTruthy();
  expect(screen.queryByText(/pays interest once a day/)).toBeNull();

  // The first one also says what is counted.
  await userEvent.click(screen.getByRole("button", about("24 hours")));
  expect(await screen.findByText(/pays interest once a day/)).toBeTruthy();
  expect(screen.getByText(/Not counted: money put in or taken out/)).toBeTruthy();
});

it("puts the smaller moves of 24 hours away under one row", async () => {
  const earned24hParts = ["A", "B", "C", "D", "E", "F", "G"].map((asset, i) => ({
    asset,
    protocol: null,
    usd: String(70 - i * 10),
  }));
  open("/", answers({}, { ...PORTFOLIO, earned24hParts }));
  expect((await rows("Earned 24h by asset")).at(-1)).toBe("Hidden (2) Smaller moves");
  await userEvent.click(screen.getByRole("button", { name: /Hidden \(2\)/ }));
  expect((await rows("Earned 24h by asset")).slice(-3)).toEqual([
    "FF+$20.00",
    "GG+$10.00",
    "Hide (2) Smaller moves",
  ]);
});

it("without a snapshot of 24 hours ago or a known number says so, not a zero", async () => {
  const earned = { ...PORTFOLIO.earned, "24h": null };
  open("/", answers({}, { ...PORTFOLIO, earned, earned24hParts: null }));
  expect(await screen.findByText(/No snapshot from 24 hours ago/)).toBeTruthy();
  expect(screen.queryByRole("table", { name: "Earned 24h by asset" })).toBeNull();

  cleanup();
  const unknown = { usd: null, ratio: null, doubts: { ...NO_DOUBTS, unpriced: ["GIFT"] } };
  open(
    "/",
    answers({}, { ...PORTFOLIO, earned: { ...earned, "24h": unknown }, earned24hParts: null }),
  );
  expect(await screen.findByText(/Not known, as “Earned 24h”/)).toBeTruthy();
});

it("the period of the chart is in the address, where a wrong one is a week", async () => {
  const router = open("/?period=2W", answers());
  expect(await chartSays()).toContain("$10,000.00");

  await userEvent.click(screen.getByRole("radio", { name: "1Y" }));
  await expect.poll(chartSays).toContain("$7,000.00");
  expect(router.state.location.search).toEqual({ period: "1Y" });
  // The navigation still knows where it is.
  expect(screen.getByRole("link", { name: "Overview" }).getAttribute("aria-current")).toBe("page");

  await userEvent.click(screen.getByRole("radio", { name: "1W" }));
  await expect.poll(chartSays).toContain("$10,000.00");
  expect(router.state.location.search).toEqual({});
});

it("crumbs take no colour from the large assets", async () => {
  const byAsset = ["AAVE", "BTC", "ETH", "LINK", "SOL", "USDC", "USDT"].map((asset) => ({
    asset,
    ...part(asset === "AAVE" ? "1" : "100", "0.1"),
  }));
  open("/", answers({}, { ...PORTFOLIO, byAsset }));
  const list = await screen.findByRole("list", { name: "Allocation by asset" });
  const grey = within(list)
    .getAllByRole("listitem")
    .filter((row) => row.querySelector(".bg-series-other"));
  expect(grey.map((row) => row.textContent)).toEqual(["AAVE$1.0010.0%"]);
});

it("has the small assets in one line", async () => {
  const byAsset = [{ asset: "SOL", ...part("9929", "0.9929") }];
  const otherAssets = { count: 9, ...part("71", "0.0071") };
  open("/", answers({}, { ...PORTFOLIO, byAsset, otherAssets }));
  expect(await parts("Allocation by asset")).toEqual([
    "SOL$9,929.0099.3%",
    "Other, 9 assets$71.000.7%",
  ]);
});

it("says what is old and what has no price", async () => {
  const points = [
    { takenAt: at(15, 10), totalUsd: "9000", status: "ok" },
    { takenAt: at(15, 11), totalUsd: "9100", status: "partial" },
  ];
  open(
    "/",
    answers(
      {
        "portfolio/history?period=1W": { points },
        "snapshots/latest": { snapshot: { takenAt: Date.now(), status: "partial" } },
      },
      {
        ...PORTFOLIO,
        byAsset: [{ asset: "SOL", ...part("10000", "1", true) }],
        unpriced: ["GIFT", "OLD"],
      },
    ),
  );
  expect(await parts("Allocation by asset")).toEqual(["SOL$10,000.00, carried over100.0%"]);
  expect(screen.getByText("No price, so not in the total: GIFT, OLD")).toBeTruthy();
  expect(await chartSays()).toContain("$9,100.00, partly carried over");
  expect(
    await screen.findByText("Some values are missing or from an earlier snapshot"),
  ).toBeTruthy();
});

it("says what the PnL is without: a coin with no price, trades that are still loading", async () => {
  const history = { complete: false, syncedTo: Date.UTC(2025, 2, 12, 12) };
  const bybit = {
    source: "bybit",
    name: "Bybit",
    asksKey: true,
    lastOkAt: Date.now(),
    error: null,
    history,
    key: null,
  };
  const pnl = { ...PORTFOLIO.pnl, unpriced: ["GIFT", "OLD"] };
  open(
    "/",
    answers({ status: { sources: [bybit] } }, { ...PORTFOLIO, pnl, historyComplete: false }),
  );
  expect(
    await screen.findByText(
      /^No price, so not in unrealized and total PnL: GIFT, OLD\. .*add a sale/,
    ),
  ).toBeTruthy();
  expect(screen.getByText("The trade history is not complete yet")).toBeTruthy();
  expect(await screen.findByText("Loaded up to Mar 12, 2025")).toBeTruthy();
});

it("names the coins whose quantities differ from the trades", async () => {
  open("/", answers({}, { ...PORTFOLIO, pnl: { ...PORTFOLIO.pnl, differing: ["ETH", "SOL"] } }));
  expect(await screen.findByText("Quantities differ from the trades: ETH, SOL")).toBeTruthy();
});

it("with no price of any coin held shows a dash for what is not known, and what was realized", async () => {
  const unknown = { totalUsd: null, unrealizedUsd: null, investedUsd: null, unpriced: ["GIFT"] };
  open("/", answers({}, { ...PORTFOLIO, pnl: { ...PORTFOLIO.pnl, ...unknown } }));
  await screen.findByText(/^No price, so not in unrealized and total PnL: GIFT\. /);
  expect(change("Total PnL")).toBe("Total PnL—All time");
  expect(change("Realized")).toBe("Realized+$1,800.50Coins sold");
  expect(change("Unrealized")).toBe("Unrealized—Coins held");
  expect(change("Invested")).toBe("Invested—Coins held");
});

it("without a coin bought the PnL is a dash, not a zero", async () => {
  open("/", answers({ "stables?period=All": allTime(null) }, { ...PORTFOLIO, pnl: null }));
  expect(await screen.findByText("No known buys")).toBeTruthy();
  expect(await screen.findByText("Under 7 days of data")).toBeTruthy();
  expect(change("Stablecoin income")).toBe("Stablecoin income—Under 7 days of data");
  expect(change("Total PnL")).toBe("Total PnL—No known buys");
  expect(change("Unrealized")).toBe("Unrealized—Coins held");
  expect(screen.queryByText(/\$0\.00/)).toBeNull();
});

it("before the first snapshot offers to take one and shows no numbers", async () => {
  open("/", answers({}, null));
  expect(await screen.findByRole("button", { name: "Take the first snapshot" })).toBeTruthy();
  expect(screen.queryByText(/\$/)).toBeNull();
  expect(screen.queryByRole("radiogroup", { name: "Period" })).toBeNull();
});

it("a chart that did not load leaves the numbers and can be tried again", async () => {
  const site: Record<string, unknown> = answers();
  delete site["portfolio/history?period=1W"];
  open("/", site);
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load the chart");
  expect(screen.getByText("10,000")).toBeTruthy();

  Object.assign(site, answers());
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await chartSays()).toContain("$10,000.00");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("the income of all the time that did not load leaves the rest and can be tried again", async () => {
  const site: Record<string, unknown> = answers();
  delete site["stables?period=All"];
  open("/", site);
  const again = await screen.findByRole("button", { name: "Try again" });
  expect(screen.getByText("10,000")).toBeTruthy();

  Object.assign(site, answers());
  await userEvent.click(again);
  expect(await screen.findByText("Since Mar 3, 2026")).toBeTruthy();
});

it("numbers that did not load can be tried again", async () => {
  const site: Record<string, unknown> = answers();
  delete site.portfolio;
  open("/", site);
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load the overview");

  Object.assign(site, answers());
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("10,000")).toBeTruthy();
});

it("the PnL chart is the total PnL at each snapshot, realized and unrealized in its readout", async () => {
  const router = open("/", answers());
  await userEvent.click(await screen.findByRole("radio", { name: "PnL" }));
  const chart = await screen.findByRole("slider", { name: "Total PnL" });
  expect(chart.getAttribute("aria-valuetext")).toMatch(
    /: \+\$1,500\.50, Realized \+\$1,800\.50 · Unrealized −\$300\.00$/,
  );
  expect(router.state.location.search).toEqual({ chart: "pnl" });
});

it("the PnL chart not counted yet says so, not a line at zero", async () => {
  open("/?chart=pnl", answers({ "portfolio/sums?period=1W": sums([null, null], [null, null]) }));
  // The PnL line and the kinds under "By kind".
  await waitFor(() => expect(screen.getAllByText("Still being counted")).toHaveLength(2));
  expect(screen.queryByRole("slider", { name: "Total PnL" })).toBeNull();
});

it("the kinds over the period read in shares, the debts below zero", async () => {
  open("/", answers());
  const chart = await screen.findByRole("slider", { name: "Allocation by kind over time" });
  expect(chart.getAttribute("aria-valuetext")).toMatch(
    /: Idle stablecoins 5\.0%, Coins 115\.0%, Debts −20\.0%$/,
  );
});

const grown = (...points: [day: number, ...ratios: (string | null)[]][]) => ({
  points: points.map(([day, portfolio, coins, btc, eth]) => ({
    takenAt: at(day, 12),
    status: "ok",
    portfolio,
    coins,
    btc,
    eth,
    breaks: [],
  })),
  counting: false,
  untold: ["USDT in Flexible Savings"],
});
const performanceSays = async () =>
  (await screen.findByRole("slider", { name: "Performance" })).getAttribute("aria-valuetext");

it("the performance is four lines in percents, of the period or of the day read, also in private", async () => {
  const router = open(
    "/",
    answers({
      "portfolio/performance?period=1W": grown(
        [13, "0", null, "0", "0"],
        [14, "0.0125", "0", null, "-0.02"],
        [15, "0.0312", "0.0846", "0.05", "0.004"],
      ),
    }),
  );
  await userEvent.click(await screen.findByRole("button", { name: "Hide amounts" }));
  await userEvent.click(await screen.findByRole("radio", { name: "Performance" }));
  expect(await performanceSays()).toMatch(
    /: Portfolio \+3\.12%, Coins \+8\.46%, BTC \+5\.00%, ETH \+0\.40%$/,
  );
  expect(router.state.location.search).toEqual({ chart: "performance" });
  expect(
    screen.getByText("Over the period, Dec 13, 2026 – Dec 15, 2026, Coins since Dec 14, 2026"),
  ).toBeTruthy();

  expect(screen.getByText(/cannot be told yet: USDT in Flexible Savings$/)).toBeTruthy();

  screen.getByRole("slider", { name: "Performance" }).focus();
  await userEvent.keyboard("{ArrowLeft}");
  expect(await performanceSays()).toMatch(
    /: Portfolio \+1\.25%, Coins 0\.00%, BTC —, ETH −2\.00%$/,
  );
  expect(screen.getByText(/^Since the start, by Dec 14, 2026/)).toBeTruthy();
});

it("the performance says why there is no line yet", async () => {
  const none = { points: [], counting: true, untold: [] };
  const site = answers({ "portfolio/performance?period=1W": none });
  open("/?chart=performance", site);
  expect(await screen.findByText("Still being counted")).toBeTruthy();
  cleanup();
  open(
    "/?chart=performance",
    answers({ "portfolio/performance?period=1W": grown([15, null, null, "0", "0"]) }),
  );
  expect(await screen.findByText("Not enough snapshots for a line")).toBeTruthy();
});

it("the performance says why the latest number of a line is a dash", async () => {
  open(
    "/?chart=performance",
    answers({
      "portfolio/performance?period=1W": grown(
        [13, "0", "0", "0", "0"],
        [14, "0.01", "0.02", "0.03", "0.04"],
        [15, null, null, null, "0.05"],
      ),
    }),
  );
  expect(await performanceSays()).toMatch(/: Portfolio —, Coins —, BTC —, ETH \+5\.00%$/);
  expect(
    screen.getByText(/^A dash or a gap in a line: what was earned then is not known/),
  ).toBeTruthy();
  expect(screen.getByText(/^No price of BTC with the latest snapshot/)).toBeTruthy();
  cleanup();

  // The last one counted is not the latest.
  const some = grown([14, "0", "0", null, "0"], [15, "0.01", "0.02", null, "0.05"]);
  open(
    "/?chart=performance",
    answers({ "portfolio/performance?period=1W": { ...some, counting: true } }),
  );
  await performanceSays();
  expect(screen.queryByText(/^No price of/)).toBeNull();
});
