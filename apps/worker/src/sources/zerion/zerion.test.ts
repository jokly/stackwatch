import { afterEach, expect, it, vi } from "vitest";
import { askedOfZerion, fullPage, zerionAnswers } from "../../../test/zerion/fake.ts";
import recorded from "../../../test/zerion/transactions.json";
import { zerion } from "./zerion.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// Not through the Worker: a fake clock does not reach into a request of its own.
it("asks for no more than three wallets in one second", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const addresses = ["3", "4", "5", "6"].map((digit) => `0x${digit.repeat(40)}`);
  vi.spyOn(globalThis, "fetch");
  zerionAnswers(Object.fromEntries(addresses.map((address) => [address, { data: [] }])));

  const source = zerion({ ZERION_API_KEY: "test-key" });
  const read = Promise.all(addresses.map((address) => source.tokens(address)));
  await vi.advanceTimersByTimeAsync(900);
  expect(askedOfZerion()).toHaveLength(3);
  await vi.advanceTimersByTimeAsync(100);
  expect(await read).toEqual([[], [], [], []]);
  expect(askedOfZerion()).toHaveLength(4);
});

it("follows only Zerion's own links: the key goes with them", async () => {
  const address = `0x${"7".repeat(40)}`;
  vi.spyOn(globalThis, "fetch");
  const elsewhere = { ...recorded, links: { next: "https://elsewhere.example/v1/wallets" } };
  zerionAnswers({ [`${address}/transactions`]: elsewhere });
  await expect(
    zerion({ ZERION_API_KEY: "test-key" }).transactions(address, { from: 0, to: 1 }),
  ).rejects.toThrow("Zerion sent a strange link");
});

const WALLET = `0x${"7".repeat(40)}`;

it("reads three full pages, and the empty one after them is no fourth", async () => {
  const address = WALLET;
  const empty = { data: [], links: { next: null } };
  const window = { from: 0, to: 1 };
  vi.spyOn(globalThis, "fetch");
  zerionAnswers({
    [`${address}/transactions`]: [
      fullPage(WALLET, 0),
      fullPage(WALLET, 1),
      fullPage(WALLET, 2),
      empty,
    ],
  });
  expect(await zerion({ ZERION_API_KEY: "test-key" }).transactions(address, window)).toHaveLength(
    300,
  );

  zerionAnswers({
    [`${address}/transactions`]: [
      fullPage(WALLET, 0),
      fullPage(WALLET, 1),
      fullPage(WALLET, 2),
      fullPage(WALLET, 3),
    ],
  });
  expect(await zerion({ ZERION_API_KEY: "test-key" }).transactions(address, window)).toBeNull();
});

it("a token without a contract on this chain is still told of", async () => {
  const [deposit] = recorded.data;
  const [first] = deposit?.attributes.transfers ?? [];
  const elsewhere = {
    fungible_info: { implementations: [{ chain_id: "polygon", address: "0x1" }] },
  };
  const attributes = { ...deposit?.attributes, transfers: [{ ...first, ...elsewhere }] };
  vi.spyOn(globalThis, "fetch");
  zerionAnswers({
    [`${WALLET}/transactions`]: { data: [{ ...deposit, attributes }], links: {} },
  });
  const window = { from: 0, to: 1 };
  const read = await zerion({ ZERION_API_KEY: "test-key" }).transactions(WALLET, window);
  expect(read?.[0]?.moved).toMatchObject([{ contract: undefined, direction: first?.direction }]);
});

it("a hash that is not one is not put into a link, and the rest of the page is read", async () => {
  const [deposit] = recorded.data;
  const odd = { ...deposit, attributes: { ...deposit?.attributes, hash: "javascript:alert(1)" } };
  vi.spyOn(globalThis, "fetch");
  zerionAnswers({ [`${WALLET}/transactions`]: { data: [odd, deposit], links: {} } });
  const read = await zerion({ ZERION_API_KEY: "test-key" }).transactions(WALLET, {
    from: 0,
    to: 1,
  });
  expect(read?.map(({ hash }) => hash)).toEqual([deposit?.attributes.hash]);
});
