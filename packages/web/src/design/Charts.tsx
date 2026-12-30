import { money, moneyChange } from "../format.ts";
import { PageHeader } from "../ui/AppShell.tsx";
import { BarChart } from "../ui/charts/BarChart.tsx";
import { ShareChart, type SharePoint } from "../ui/charts/ShareChart.tsx";
import { type PricePoint, PriceChart } from "../ui/charts/PriceChart.tsx";
import { LineChart, type LinePoint } from "../ui/charts/LineChart.tsx";
import type { ValuePoint } from "../ui/charts/chartScale.ts";
import { ValueChart } from "../ui/charts/ValueChart.tsx";
import { TAKEN_AT } from "./demo.ts";
import { Specimen } from "./Specimen.tsx";

const DAY = 24 * 60 * 60_000;

/** The same numbers every time: a wave and a little noise. */
const wave = (i: number, period: number) => Math.sin(i / period) + ((i * 7919) % 13) / 13 - 0.5;

const PNL: ValuePoint[] = Array.from({ length: 30 }, (_, i) => {
  const realized = 400 + i * 12;
  const unrealized = -900 + i * 45 + wave(i, 3) * 250;
  return {
    at: TAKEN_AT - (29 - i) * DAY,
    value: String(realized + unrealized),
    partial: i === 9,
    detail: `Realized ${moneyChange(String(realized))} · Unrealized ${moneyChange(String(unrealized))}`,
  };
});

const dayOf = (back: number) => new Date(TAKEN_AT - back * DAY).toISOString().slice(0, 10);

const INCOME = Array.from({ length: 30 }, (_, i) => {
  const paid = i < 3 ? null : 2.4 + wave(i, 2) * 0.3;
  const grown = i < 3 ? null : 1.5 + wave(i, 1) * 2.6;
  const usd = paid === null || grown === null ? null : String(paid + grown);
  return {
    day: dayOf(29 - i),
    value: usd,
    text: usd === null ? "Not known" : moneyChange(usd),
    detail:
      usd === null
        ? undefined
        : `Exchanges ${money(String(paid))} · Protocols ${moneyChange(String(grown))}`,
  };
});

const KINDS = [
  { label: "Stablecoins in deposits", series: 3 },
  { label: "Idle stablecoins", series: 2 },
  { label: "Coins", series: 1 },
  { label: "Debts", series: 4, loan: true },
] as const;
const SHARES: SharePoint[] = Array.from({ length: 30 }, (_, i) => {
  const deposits = 0.3 + i * 0.006;
  const idle = 0.08 + wave(i, 4) * 0.03;
  const debts = i > 20 ? -0.1 : 0;
  return {
    at: TAKEN_AT - (29 - i) * DAY,
    shares: [deposits, idle, 1 - deposits - idle - debts, debts].map(String),
  };
});

/** Four lines from one start, one with a gap, a day of it carried over. */
const LINES = [
  { label: "Portfolio", colour: "ink", measured: true },
  { label: "Coins", colour: 1, measured: true },
  { label: "BTC", colour: 2 },
  { label: "ETH", colour: 4 },
] as const;
const GROWTH: LinePoint[] = Array.from({ length: 30 }, (_, i) => {
  const btc = i * 0.003 + (i && wave(i, 3) * 0.02);
  const eth = i * 0.001 + (i && wave(i, 2) * 0.04);
  const coins = btc * 0.4 + eth * 0.5 + (i && wave(i, 5) * 0.01);
  return {
    at: TAKEN_AT - (29 - i) * DAY,
    values: [coins * 0.3 + i * 0.0002, coins, btc, eth].map(String),
    partial: i === 9,
    breaks: i === 20 ? [0, 1] : [],
  };
});

const closeOf = (i: number) => 100 + i * 0.4 + wave(i, 5) * 6;
const PRICES: PricePoint[] = Array.from({ length: 60 }, (_, i) => {
  const [open, close] = [closeOf(i - 1), closeOf(i)];
  const at = Date.parse(dayOf(59 - i));
  const trade = { at: at + DAY / 2, qty: "1.5", priceUsd: String(close) };
  return {
    at,
    priceUsd: String(close),
    candle: {
      openUsd: String(open),
      highUsd: String(Math.max(open, close) + 1.5),
      lowUsd: String(Math.min(open, close) - 1.5),
    },
    trades:
      i === 12 || i === 40
        ? [0, 1, 2].slice(i === 40 ? 2 : 0).map((id) => ({ ...trade, id, side: "buy" as const }))
        : i === 30
          ? [{ ...trade, id: 3, side: "sell" as const }]
          : [],
  };
});
const RATES = PRICES.map(({ at }, i): PricePoint => ({
  at,
  priceUsd: String(1.1 + i * 0.0001),
  candle: null,
  trades: [],
}));

/** The charts of a time: what is had, what each day brought, what it is made of. */
export function Charts() {
  return (
    <>
      <PageHeader title="Charts" />
      <Specimen
        title="Value chart, signed"
        from="ValueChart.tsx"
        note="For a number that can be below zero, as the PnL: green above zero, red below it, and the zero line drawn. A line under the readout says what it is made of."
      >
        <ValueChart label="Total PnL, example" points={PNL} signed />
      </Specimen>
      <Specimen
        title="Line chart"
        from="LineChart.tsx"
        note="What grew better from the same start, in percents: the one it is about is thicker, in the colour of the text. The names above tell the whole period, or the point that is read. A gap: how it grew there is not known."
      >
        <LineChart label="Performance, example" lines={LINES} points={GROWTH} />
      </Specimen>
      <Specimen
        title="Price chart"
        from="PriceChart.tsx"
        note="The price of a coin in candles: green where it went up, red where it went down. A green B under it is a buy, a red S over it a sell, with their number when there are several: a reading lists them. The one chart drawn by a library, with the logo its licence asks for."
      >
        <PriceChart label="Price, example" points={PRICES} unit="day" />
      </Specimen>
      <Specimen
        title="Price chart, a line"
        from="PriceChart.tsx"
        note="Where the source tells only one price of a day."
      >
        <PriceChart label="Price of a dollar, example" points={RATES} unit="day" />
      </Specimen>
      <Specimen
        title="Bar chart"
        from="BarChart.tsx"
        note="What each day, week or month brought by itself: a gain up in green, a loss down in red. A bar that is not known is left out, not drawn at zero."
      >
        <BarChart label="Stablecoin income, example" unit="day" bars={INCOME} />
      </Specimen>
      <Specimen
        title="Share chart"
        from="ShareChart.tsx"
        note="How the parts of a whole moved: stacked up to 100%, what is owed below zero, in the colours of Allocation."
      >
        <ShareChart label="Allocation by kind over time, example" parts={KINDS} points={SHARES} />
      </Specimen>
    </>
  );
}
