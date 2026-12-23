import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

// Tests never reach the network: a test that needs an answer stubs `fetch` itself.
beforeEach(() => {
  vi.stubGlobal("fetch", (input: RequestInfo | URL) =>
    Promise.reject(new Error(`no fake answer for ${input instanceof Request ? input.url : input}`)),
  );
});
afterEach(() => {
  cleanup();
  // The private mode of one test is not the next one's.
  localStorage.clear();
  vi.unstubAllGlobals();
});
