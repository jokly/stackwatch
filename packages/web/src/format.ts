/**
 * Numbers and times as the dashboard writes them. The interface is in English.
 *
 * Amounts and ratios are text, as the API gives them: every digit is there until it is rounded
 * here, and a screen cannot calculate with them by accident.
 */

const LOCALE = "en-US";
const MINUS = "−";
/** What stands where there is no number to show. */
export const NONE = "—";

const number = (options: Intl.NumberFormatOptions) => new Intl.NumberFormat(LOCALE, options);
const usd = number({ style: "currency", currency: "USD" });
const smallPrice = number({ style: "currency", currency: "USD", maximumSignificantDigits: 4 });
const lowPrice = number({
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 4,
});
const upTo2 = number({ maximumFractionDigits: 2 });
const upTo4 = number({ maximumFractionDigits: 4 });
const upTo8 = number({ maximumFractionDigits: 8 });
const ratio2 = number({ style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ratio1 = number({ style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });

let amountsHidden = false;
/**
 * Private mode, for a screen others can see: every amount in dollars and every quantity is `$****`,
 * prices and ratios stay. What is shown already changes once it is drawn again.
 */
export function hideAmounts(hide: boolean) {
  amountsHidden = hide;
}
/** `−$2,000.00` is `−$****`: the sign stays, the size goes, also of `<$0.01`. */
const masked = (text: string) => (amountsHidden ? text.replace(/<?(\$?)[\d.,]+/, "$1****") : text);

const isNegative = (value: string) => Number(value) < 0;
/** Without its sign. Intl rounds such a text as it is, not through a JS number. */
const sizeOf = (value: string) => value.replace(/^-/, "") as `${number}`;

/** A value too small for its format is `<$0.01`, not a zero: zero means there is nothing. */
function notLost(value: string, format: Intl.NumberFormat, smallest: number): string {
  const size = sizeOf(value);
  const text = format.format(size);
  const lost = Number(size) > 0 && text === format.format(0);
  return (isNegative(value) ? MINUS : "") + (lost ? `<${format.format(smallest)}` : text);
}

/** `$48,217.36`, a loan `−$2,000.00`. */
export const money = (value: string) => masked(notLost(value, usd, 0.01));

/** For a cheap coin two decimals say too little: `$0.00001234`, `$0.9998`, `$3.4512`. */
export function price(value: string): string {
  const size = sizeOf(value);
  const sign = isNegative(value) ? MINUS : "";
  if (Number(size) > 0 && Number(size) < 1) {
    const text = smallPrice.format(size);
    // `$0.5` and, of 0.99999, `$1`: a price has two decimals at least.
    if (/\.\d\d/.test(text)) return sign + text;
  }
  return sign + (Number(size) < 10 ? lowPrice : usd).format(size);
}

/** Fewer decimals for larger amounts: `12,400.5`, `3.1007`, `0.21840001`. */
export function quantity(value: string): string {
  const size = Number(sizeOf(value));
  if (size >= 1000) return masked(notLost(value, upTo2, 0.01));
  return masked(size >= 1 ? notLost(value, upTo4, 0.0001) : notLost(value, upTo8, 0.00000001));
}

/** Of a ratio: 0.0412 is `4.12%`. */
export const percent = (ratio: string) => notLost(ratio, ratio2, 0.0001);

/** A part of the whole, one decimal: `47.3%`. */
export const share = (ratio: string) => notLost(ratio, ratio1, 0.001);

/** A change has a sign, unless it rounds to zero. */
function signed(value: string, format: Intl.NumberFormat): string {
  const size = format.format(sizeOf(value));
  if (size === format.format(0)) return size;
  return (isNegative(value) ? MINUS : "+") + size;
}
export const moneyChange = (value: string) => masked(signed(value, usd));
export const percentChange = (ratio: string) => signed(ratio, ratio2);

/** Whole but for the error of floating point. */
const isWhole = (size: number) => Math.abs(size - Math.round(size)) < size * 1e-6;

/**
 * Labels of an axis of prices with this step: `$48K`, `$48.5K`, `$480`, all with the same decimals.
 * Numbers here: the marks of an axis are the chart's own, not amounts of the portfolio.
 */
export function axisPrice(step: number, max: number): (value: number) => string {
  const [unit, suffix] = max >= 1e6 ? [1e6, "M"] : max >= 1e4 ? [1e3, "K"] : [1, ""];
  // As many as write the step whole: of 2.5 one, of 20 none.
  let digits = 0;
  while (digits < 20 && !isWhole((step / unit) * 10 ** digits)) digits++;
  const format = number({ minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (value) => `${value < 0 ? MINUS : ""}$${format.format(Math.abs(value) / unit)}${suffix}`;
}

/** The same of amounts. Hidden, the axis has no labels: `$****K` would still tell the size. */
export function axisMoney(step: number, max: number): (value: number) => string {
  const label = axisPrice(step, max);
  return (value) => (amountsHidden ? "" : label(value));
}

/** Labels of an axis of changes with this step, a ratio: `+5%`, `−2.5%`, `0%`. Never hidden. */
export function axisChange(step: number): (ratio: number) => string {
  const digits = Math.max(0, Math.ceil(-Math.log10(step * 100) - 1e-9));
  const format = number({ minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (ratio) =>
    ratio === 0 ? "0%" : `${ratio < 0 ? MINUS : "+"}${format.format(Math.abs(ratio) * 100)}%`;
}

const time = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(LOCALE, { hourCycle: "h23", ...options });
const hourMinute = time({ hour: "2-digit", minute: "2-digit" });
const monthDay = time({ month: "short", day: "numeric" });
const monthDayYear = time({ month: "short", day: "numeric", year: "numeric" });
const monthYear = time({ month: "short", year: "numeric" });

/** Times are Unix milliseconds and are shown in the browser's time zone. */
export const clock = (at: number) => hourMinute.format(at);
export const day = (at: number) => monthDay.format(at);
export const month = (at: number) => monthYear.format(at);
export const date = (at: number) => monthDayYear.format(at);
export const dateTime = (at: number) => `${date(at)}, ${clock(at)}`;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** `2026-12-31`, a day of the calendar whatever the time zone, as `Dec 31, 2026`. */
export const calendarDay = (text: string) => date(Date.parse(`${text}T00:00`));

/** `2026-12-15T14:05` in the browser's time zone, for an `Input type="datetime-local"`. */
export const dateTimeInput = (at: number) =>
  new Date(at - new Date(at).getTimezoneOffset() * MINUTE).toISOString().slice(0, 16);

/** `2026-12-15`, for an `Input type="date"`. */
export const dateInput = (at: number) => dateTimeInput(at).slice(0, 10);

/** `23 min ago`. */
export function ago(at: number, now: number): string {
  const passed = now - at;
  if (passed < MINUTE) return "just now";
  if (passed < HOUR) return `${Math.floor(passed / MINUTE)} min ago`;
  if (passed < DAY) return `${Math.floor(passed / HOUR)} h ago`;
  return `${Math.floor(passed / DAY)} d ago`;
}

/** `in 9 days`, only the whole ones. */
export function until(at: number, now: number): string {
  const days = Math.floor((at - now) / DAY);
  if (days < 1) return "in less than a day";
  return days === 1 ? "in 1 day" : `in ${days} days`;
}

/** `0xd8dA…6045`: enough to tell one's own addresses apart. */
export const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
