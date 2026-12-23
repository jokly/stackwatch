import { type Decimal, decimal as parse } from "@stackwatch/core/common/decimal";
import { customType } from "drizzle-orm/sqlite-core";

/** A `Decimal` in the code, text in D1: SQLite's numbers are not exact. */
export const decimal = customType<{ data: Decimal; driverData: string }>({
  dataType: () => "text",
  toDriver: (value) => value.toFixed(),
  fromDriver: parse,
});

/** Named `Decimal`s, any of them null, as one JSON text: they are written and read together. */
export const decimals = <Name extends string>(name: string) =>
  customType<{ data: Record<Name, Decimal | null>; driverData: string }>({
    dataType: () => "text",
    toDriver: (value) =>
      JSON.stringify(
        Object.fromEntries(
          Object.entries<Decimal | null>(value).map(([key, one]) => [key, one?.toFixed() ?? null]),
        ),
      ),
    fromDriver: (text) =>
      Object.fromEntries(
        Object.entries(JSON.parse(text) as Record<string, string | null>).map(([key, one]) => [
          key,
          one === null ? null : parse(one),
        ]),
      ) as Record<Name, Decimal | null>,
  })(name);
