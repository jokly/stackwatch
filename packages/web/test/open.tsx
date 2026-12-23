import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { vi } from "vitest";
import { createAppRouter } from "../src/router.tsx";
import { Toaster } from "../src/ui/Toaster.tsx";

/** Answers a request that changes something, by what it has sent. */
export type Change = (body: unknown) => Response;

/**
 * Opens the app at an address, as the browser does. `answers`: what `GET /api/<path>` gives, by
 * the path (a promise: when it comes), and a `Change` for `POST <path>`; any other request fails. Gives the router back: its
 * address holds the filters.
 */
export function open(address: string, answers: Record<string, unknown> = {}) {
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    const path = url.replace("/api/", "");
    if (init?.method) {
      const change = answers[`${init.method} ${path}`] as Change | undefined;
      if (change)
        return Promise.resolve(
          change(typeof init.body === "string" ? JSON.parse(init.body) : undefined),
        );
    }
    return path in answers && !init?.method
      ? Promise.resolve(answers[path]).then((answer) => Response.json(answer))
      : Promise.reject(new Error(`no answer for ${url}`));
  });
  const router = createAppRouter(createMemoryHistory({ initialEntries: [address] }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Toaster>
        <RouterProvider router={router} />
      </Toaster>
    </QueryClientProvider>,
  );
  return router;
}
