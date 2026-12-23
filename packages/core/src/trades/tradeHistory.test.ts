import { expect, it } from "vitest";
import { isHistoryComplete, loadedTo } from "./tradeHistory.ts";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 16, 12);

it("is not complete while the last days are missing", () => {
  expect(isHistoryComplete(null, NOW)).toBe(false);
  expect(isHistoryComplete(NOW - 24 * HOUR, NOW)).toBe(false);
  expect(isHistoryComplete(NOW - HOUR, NOW)).toBe(true);
});

it("several histories are loaded as far as the last of them, and with none nothing is missing", () => {
  expect(loadedTo([NOW, NOW - HOUR])).toBe(NOW - HOUR);
  expect(loadedTo([NOW, null])).toBeNull();
  expect(loadedTo([null, NOW])).toBeNull();
  expect(isHistoryComplete(loadedTo([]), NOW)).toBe(true);
});
