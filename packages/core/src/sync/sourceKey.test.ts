import { expect, it } from "vitest";
import { keyTerm } from "./sourceKey.ts";

const NOW = Date.UTC(2026, 11, 16, 12);

it("warns of a key's end two weeks before it", () => {
  expect(keyTerm(Date.UTC(2026, 11, 30, 13), NOW)).toBe("valid");
  expect(keyTerm(Date.UTC(2026, 11, 30, 12), NOW)).toBe("expiring");
  expect(keyTerm(NOW, NOW)).toBe("expired");
  expect(keyTerm(null, NOW)).toBe("valid");
});
