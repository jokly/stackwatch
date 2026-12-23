import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { open } from "../test/open.tsx";

/** The open screen by the navigation and by its heading. */
const opened = () => [
  screen.getAllByRole("link", { current: "page" }).map((link) => link.textContent),
  screen.getByRole("heading", { level: 1 }).textContent,
];

it("opens a screen by its address and goes to another without a reload", async () => {
  const router = open("/assets/trades");
  await screen.findByRole("heading", { name: "Assets" });
  expect(opened()).toEqual([["Assets", "Trades"], "Assets"]);

  await userEvent.click(screen.getByRole("link", { name: "Holdings" }));
  await screen.findByRole("link", { name: "Holdings", current: "page" });
  expect(opened()).toEqual([["Assets", "Holdings"], "Assets"]);
  expect(router.state.location.href).toBe("/assets");

  await userEvent.click(screen.getByRole("link", { name: "Overview" }));
  await screen.findByRole("heading", { name: "Overview" });
  expect(opened()).toEqual([["Overview"], "Overview"]);
  expect(router.state.location.href).toBe("/");
});

it("an unknown address keeps the navigation", async () => {
  open("/nope");
  expect(await screen.findByText("There is no such screen")).toBeTruthy();
  expect(screen.getAllByRole("link")).toHaveLength(5);
});
