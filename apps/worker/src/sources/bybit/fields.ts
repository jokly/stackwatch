import { decimal, ZERO } from "@stackwatch/core/common/decimal";
import { z } from "zod";

/** The values of Bybit's answers: numbers and times come as text. */
export const number = z.string().transform((text, ctx) => {
  try {
    return decimal(text);
  } catch {
    ctx.addIssue("Not a decimal number");
    return z.NEVER;
  }
});
/** Empty where there is none. */
export const numberOrZero = z
  .literal("")
  .transform(() => ZERO)
  .or(number);
export const time = z.string().regex(/^\d+$/).transform(Number);
