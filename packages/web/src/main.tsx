import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createAppRouter } from "./router.tsx";
import "./styles.css";
import { Toaster } from "./ui/Toaster.tsx";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root");

/** Snapshots come by themselves, every hour: a screen that stays open must not grow old. */
const client = new QueryClient({
  defaultOptions: { queries: { refetchInterval: 5 * 60_000 } },
});

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <Toaster>
        <RouterProvider router={createAppRouter()} />
      </Toaster>
    </QueryClientProvider>
  </StrictMode>,
);
