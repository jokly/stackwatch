import { expect, it } from "vitest";
import { isMovesComplete } from "./move.ts";

const DAY = 24 * 3_600_000;
const NOW = Date.UTC(2026, 11, 18, 12);

it("the history is complete while it is behind by less than the days a move may take", () => {
  expect(isMovesComplete(null, NOW)).toBe(false);
  expect(isMovesComplete(NOW - 4 * DAY, NOW)).toBe(false);
  expect(isMovesComplete(NOW - 2 * DAY, NOW)).toBe(true);
});
