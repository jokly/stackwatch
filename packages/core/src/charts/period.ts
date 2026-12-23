import { refuseFaults } from "../common/refusal.ts";
import type { TimeWindow } from "../trades/tradeHistory.ts";

const DAY = 24 * 3_600_000;
/** What the PnL is counted over when nobody says. */
const PNL_PERIOD = 30 * DAY;

/** From `from` until `to`, without `to` itself. Throws a `Refusal` when there is no time in it. */
export function period(from: number, to: number): TimeWindow {
  refuseFaults({ from: from < to ? null : "The period has to start before it ends" });
  return { from, to };
}

/** Up to now and 30 days long, where it is not said. */
export function pnlPeriod(
  asked: { from?: number | undefined; to?: number | undefined },
  now: number,
): TimeWindow {
  const to = asked.to ?? now;
  return period(asked.from ?? to - PNL_PERIOD, to);
}
