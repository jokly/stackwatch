import {
  CandlestickSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  LineSeries,
  LineStyle,
  type SeriesMarker,
  TickMarkType,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef } from "react";
import { axisPrice, clock, dateTime, day, month, price, quantity } from "../../format.ts";
import { cx } from "../cx.ts";
import { barName } from "./BarChart.tsx";
import { useReading } from "./useChart.ts";

interface PriceTrade {
  id: number;
  side: "buy" | "sell";
  at: number;
  qty: string;
  priceUsd: string;
}
export interface PricePoint {
  /** The start of a candle, or the moment of the price. */
  at: number;
  priceUsd: string;
  /** Null in all the points of a line. */
  candle: { openUsd: string; highUsd: string; lowUsd: string } | null;
  /** From this point to the next one, oldest first. */
  trades: readonly PriceTrade[];
}
/** What a candle is: some hours, or a day or a week of UTC. */
export type PriceUnit = "time" | "day" | "week";

interface PriceChartProps {
  /** `Price of BTC`. */
  label: string;
  /** By time, the oldest first, at least one. */
  points: readonly PricePoint[];
  unit: PriceUnit;
}

const SIDES = { buy: "Bought", sell: "Sold" };
const tradeText = ({ side, qty, priceUsd }: PriceTrade) =>
  `${SIDES[side]} ${quantity(qty)} at ${price(priceUsd)}`;
/** The readout has no room for more: the rest is in the list of the trades. */
const LISTED = 4;

const isoDay = (at: number) => new Date(at).toISOString().slice(0, 10);
type Drawn = {
  chart: IChartApi;
  series: ISeriesApi<"Candlestick" | "Line">;
  timeOf: TimeOf;
};
type TimeOf = (point: Pick<PricePoint, "at">) => UTCTimestamp;

/**
 * The price over time, candles or a line, with a B under it where the coin was bought and an S over it
 * where it was sold. The one chart drawn by a library (Lightweight Charts). It is read as the others
 * are, by a pointer, a finger or the arrow keys: what lies over the canvas takes them.
 */
export function PriceChart({ label, points, unit }: PriceChartProps) {
  const place = useRef<HTMLDivElement>(null);
  const drawn = useRef<Drawn>(null);
  const last = points.length - 1;
  const { index, handlers } = useReading(points.length, (x) => {
    const nearest = drawn.current?.chart.timeScale().coordinateToLogical(x) ?? last;
    return Math.min(last, Math.max(0, nearest));
  });

  useEffect(() => {
    if (!place.current) return;
    drawn.current = draw(place.current, points, unit);
    const { chart } = drawn.current;
    return () => {
      drawn.current = null;
      chart.remove();
    };
  }, [points, unit]);

  useEffect(() => {
    const point = index === null ? undefined : points[index];
    if (!drawn.current) return;
    const { chart, series, timeOf } = drawn.current;
    if (point) chart.setCrosshairPosition(Number(point.priceUsd), timeOf(point), series);
    else chart.clearCrosshairPosition();
  }, [index, points, unit]);

  const point = points[index ?? last];
  if (!point) return null;
  const time =
    point.candle && unit !== "time" ? barName(unit, isoDay(point.at)) : dateTime(point.at);
  const { trades } = point;
  const told = trades.map((trade) => `${tradeText(trade)}, ${dateTime(trade.at)}`);
  return (
    // Its own layers: the logo, a link, is over what takes the pointer, and that is over the canvas.
    <div className="relative isolate h-70">
      <div ref={place} className="h-full" />
      <div
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index ?? last}
        aria-valuetext={[`${time}: ${price(point.priceUsd)}`, ...told].join("; ")}
        {...handlers}
        // A tap leaves the readout there to be read, until one elsewhere or a scroll of the page.
        onPointerLeave={(event) => event.pointerType === "mouse" && handlers.onPointerLeave()}
        onPointerCancel={handlers.onPointerLeave}
        className="absolute inset-0 z-2 touch-pan-y rounded-control select-none"
      />
      {index !== null && (
        <div
          aria-hidden
          className={cx(
            "pointer-events-none absolute top-0 z-4 rounded-control bg-control px-3 py-2 text-caption shadow-float",
            // Away from the finger.
            index > last / 2 ? "left-0" : "right-14",
          )}
        >
          <div className="num text-body font-semibold">{price(point.priceUsd)}</div>
          <div className="num text-ink-soft">{time}</div>
          {trades.slice(0, LISTED).map((trade) => (
            <div key={trade.id} className="num mt-1.5">
              {tradeText(trade)}
              <div className="text-ink-soft">{dateTime(trade.at)}</div>
            </div>
          ))}
          {trades.length > LISTED && (
            <div className="mt-1.5 text-ink-soft">and {trades.length - LISTED} more</div>
          )}
        </div>
      )}
    </div>
  );
}

function draw(place: HTMLDivElement, points: readonly PricePoint[], unit: PriceUnit): Drawn {
  const theme = getComputedStyle(place);
  const colour = (name: string) => rgbOf(theme.getPropertyValue(`--color-${name}`));
  const isLine = points.every(({ candle }) => candle === null);
  // The library knows only UTC. A day or a week of UTC stays so; what is a moment is moved to the
  // browser's time, all by one offset: two hours of a change of the clocks would become the same.
  const isMoment = isLine || unit === "time";
  const shift = isMoment ? new Date(points.at(-1)?.at ?? 0).getTimezoneOffset() * -60_000 : 0;
  const timeOf: TimeOf = ({ at }) => ((at + shift) / 1000) as UTCTimestamp;

  const chart = createChart(place, {
    autoSize: true,
    layout: {
      background: { color: "transparent" },
      textColor: colour("ink-faint"),
      fontFamily: theme.fontFamily,
      fontSize: 13,
      attributionLogo: true,
    },
    grid: { vertLines: { visible: false }, horzLines: { color: colour("line") } },
    crosshair: {
      vertLine: { color: colour("ink-soft"), style: LineStyle.Solid, labelVisible: false },
      horzLine: { visible: false, labelVisible: false },
    },
    rightPriceScale: { borderVisible: false, entireTextOnly: true },
    timeScale: {
      borderVisible: false,
      // Without it a mark within a day comes to the formatter as one more day.
      timeVisible: unit === "time",
      // Five hundred weeks fit on a phone.
      minBarSpacing: 0.1,
      tickMarkFormatter: (time: UTCTimestamp, type: TickMarkType) => {
        if (type === TickMarkType.Time) return clock(time * 1000 - shift);
        const at = Date.parse(`${isoDay(time * 1000)}T00:00`);
        return type === TickMarkType.DayOfMonth ? day(at) : month(at);
      },
    },
    // The period is chosen under the chart, and a finger on it scrolls the page.
    handleScroll: false,
    handleScale: false,
  });
  // Its link would tell TradingView the address of the page: where the app is and which coin is held.
  place.querySelector<HTMLAnchorElement>("#tv-attr-logo")?.setAttribute("href", LOGO_LINK);
  /** All of the points, with room at the ends for half of a mark. */
  const fit = () => {
    const room = (EDGE * points.length) / Math.max(EDGE, chart.timeScale().width());
    chart.timeScale().setVisibleLogicalRange({ from: -room, to: points.length - 1 + room });
  };
  chart.timeScale().subscribeSizeChange(fit);

  const lowest = Math.min(...points.map((one) => Number(one.candle?.lowUsd ?? one.priceUsd)));
  // As many digits as the price has, and four more: the marks of the axis stand no closer.
  const digits = lowest > 0 ? Math.max(2, 4 - Math.floor(Math.log10(lowest))) : 8;
  const common = {
    priceLineVisible: false,
    lastValueVisible: false,
    priceFormat: {
      type: "custom" as const,
      minMove: 10 ** -digits,
      base: 10 ** digits,
      formatter: (value: number) => price(String(value)),
      tickmarksFormatter: (marks: number[]) =>
        marks.map(axisPrice(Math.abs((marks[1] ?? 1) - (marks[0] ?? 0)), Math.max(...marks))),
    },
  };
  const series = isLine
    ? chart.addSeries(LineSeries, {
        ...common,
        color: colour("lume"),
        lineWidth: 2,
        pointMarkersVisible: points.length === 1,
      })
    : chart.addSeries(CandlestickSeries, {
        ...common,
        upColor: colour("gain"),
        wickUpColor: colour("gain"),
        downColor: colour("loss"),
        wickDownColor: colour("loss"),
        borderVisible: false,
      });
  series.setData(
    points.map((point) => {
      const [time, close] = [timeOf(point), Number(point.priceUsd)];
      return point.candle
        ? {
            time,
            close,
            open: Number(point.candle.openUsd),
            high: Number(point.candle.highUsd),
            low: Number(point.candle.lowUsd),
          }
        : { time, value: close };
    }),
  );
  createSeriesMarkers(
    series,
    markersOf(points, timeOf, { buy: colour("gain"), sell: colour("loss") }),
  );
  fit();
  return { chart, series, timeOf };
}

/** In pixels. */
const EDGE = 12;
const LOGO_LINK = "https://www.tradingview.com/";

/** One for all the buys of a point and one for all its sells, with their number: `B 3`. */
export function markersOf(
  points: readonly Pick<PricePoint, "at" | "trades">[],
  timeOf: TimeOf,
  colours: Record<PriceTrade["side"], string>,
): SeriesMarker<UTCTimestamp>[] {
  return points.flatMap((point) =>
    (["buy", "sell"] as const).flatMap((side): SeriesMarker<UTCTimestamp>[] => {
      const count = point.trades.filter((trade) => trade.side === side).length;
      if (count === 0) return [];
      const color = colours[side];
      const text = `${side === "buy" ? "B" : "S"}${count > 1 ? ` ${count}` : ""}`;
      return [
        side === "buy"
          ? { time: timeOf(point), color, text, position: "belowBar", shape: "arrowUp" }
          : { time: timeOf(point), color, text, position: "aboveBar", shape: "arrowDown" },
      ];
    }),
  );
}

/** The library reads only `rgb()`, and the theme is in `oklch()`: a canvas tells what is drawn. */
function rgbOf(colour: string): string {
  const pen = new OffscreenCanvas(1, 1).getContext("2d");
  if (!pen) return "gray";
  pen.fillStyle = colour;
  pen.fillRect(0, 0, 1, 1);
  const [red, green, blue] = pen.getImageData(0, 0, 1, 1).data;
  return `rgb(${red}, ${green}, ${blue})`;
}
