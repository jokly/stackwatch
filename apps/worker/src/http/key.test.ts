import { exports } from "cloudflare:workers";
import { Status } from "@stackwatch/contract/status";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sync } from "../../test/api.ts";
import apiKey from "../../test/bybit/apiKey.json";
import { bybitAnswers } from "../../test/bybit/fake.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 16, 12);
/** `expiredAt` of the recorded answer. */
const EXPIRES_AT = Date.UTC(2027, 2, 15, 10);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

/** A sync when Bybit has nothing and says this of the key; then what the status has. */
async function syncedWith(aboutKey: object) {
  bybitAnswers({ key: aboutKey });
  expect(await sync()).toBe(200);
  return status();
}
async function status() {
  const response = await exports.default.fetch("https://stackwatch.test/api/status");
  return Status.parse(await response.json()).sources.find(({ source }) => source === "bybit");
}
const answer = (change: object) => ({ ...apiKey, result: { ...apiKey.result, ...change } });

it("a sync tells until when the key works, and the status when its end is near", async () => {
  expect((await syncedWith(apiKey))?.key).toEqual({
    checkedAt: NOW,
    expiresAt: EXPIRES_AT,
    term: "valid",
    readOnly: true,
  });
  vi.setSystemTime(EXPIRES_AT - 14 * DAY);
  expect((await status())?.key?.term).toBe("expiring");
  vi.setSystemTime(EXPIRES_AT);
  expect((await status())?.key?.term).toBe("expired");
});

it("tells of a key that can do more than read", async () => {
  expect((await syncedWith(answer({ readOnly: 0 })))?.key?.readOnly).toBe(false);
});

it.each(["1970-01-01T00:00:00Z", "", undefined])(
  "a key with the end %j has none",
  async (expiredAt) => {
    expect((await syncedWith(answer({ expiredAt })))?.key).toMatchObject({
      expiresAt: null,
      term: "valid",
    });
  },
);

it("a failed check keeps the last answer and lets the trades in", async () => {
  await syncedWith(apiKey);
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

  vi.setSystemTime(NOW + DAY);
  expect(await syncedWith({ retCode: 10004, retMsg: "test-key", result: {} })).toMatchObject({
    lastOkAt: NOW + DAY,
    error: null,
    // 20 weeks from the oldest trade Bybit has, an hour less with each window after the first.
    history: { syncedTo: NOW - 590 * DAY - 18 * HOUR },
    key: { checkedAt: NOW, expiresAt: EXPIRES_AT },
  });
  // Without the key, which Bybit quotes.
  expect(logged.mock.calls).toEqual([
    [
      "The check of the API key failed:",
      "Bybit: the signature is wrong: check BYBIT_API_SECRET (10004)",
    ],
  ]);
});

it("forgets the old key's end once a new key works, also when its check fails", async () => {
  await syncedWith(apiKey);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.setSystemTime(EXPIRES_AT + DAY);
  expect((await status())?.key?.term).toBe("expired");
  expect(await syncedWith({ retCode: 10006, result: {} })).toMatchObject({
    error: null,
    key: null,
  });
});
