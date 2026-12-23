import { act, fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { Address } from "./Asset.tsx";
import { Button } from "./Button.tsx";
import { Field, Input } from "./Field.tsx";
import { Toaster, useToast } from "./Toaster.tsx";

afterEach(() => {
  vi.useRealTimers();
});

it("does not run an action again while it is busy", async () => {
  const onClick = vi.fn<() => void>();
  render(
    <Button busy onClick={onClick}>
      Add trade
    </Button>,
  );
  const button = screen.getByRole("button", { name: "Add trade" });
  await userEvent.tab();
  expect(document.activeElement).toBe(button);
  await userEvent.keyboard("{Enter}");
  await userEvent.click(button);
  expect(onClick).not.toHaveBeenCalled();
});

it("reads the error of a field together with it", () => {
  render(
    <Field label="Quantity" hint="Up to 8 decimals" error="Enter an amount above zero">
      <Input />
    </Field>,
  );
  const input = screen.getByRole("textbox", { name: "Quantity" });
  expect(input.getAttribute("aria-invalid")).toBe("true");
  const described = input.getAttribute("aria-describedby") ?? "";
  expect(document.getElementById(described)?.textContent).toBe("Enter an amount above zero");
});

it("copies the whole address, not the short one", async () => {
  const user = userEvent.setup();
  render(<Address value="0x1111222233334444555566667777888899990000" />);
  await user.click(screen.getByRole("button", { name: "Copy address" }));
  expect(await screen.findByText("Copied", { selector: "[role=status]" })).toBeTruthy();
  expect(await navigator.clipboard.readText()).toBe("0x1111222233334444555566667777888899990000");
});

it("says that it could not copy where there is no clipboard", async () => {
  const user = userEvent.setup();
  // `navigator.clipboard` is undefined there, so the call throws and rejects nothing.
  vi.spyOn(navigator.clipboard, "writeText").mockImplementation(() => {
    throw new TypeError("writeText of undefined");
  });
  render(<Address value="0x1111222233334444555566667777888899990000" />);
  await user.click(screen.getByRole("button", { name: "Copy address" }));
  expect(await screen.findByText("Could not copy", { selector: "[role=status]" })).toBeTruthy();
});

function Toasts() {
  const toast = useToast();
  return (
    <>
      <button type="button" onClick={() => toast.done("Trade added")}>
        add
      </button>
      <button type="button" onClick={() => toast.failed("The trade was not added")}>
        fail
      </button>
    </>
  );
}

it("keeps a failure on the screen after a success has gone", async () => {
  vi.useFakeTimers();
  render(
    <Toaster>
      <Toasts />
    </Toaster>,
  );
  fireEvent.click(screen.getByText("add"));
  fireEvent.click(screen.getByText("fail"));
  expect(screen.getAllByText("Trade added")).not.toHaveLength(0);
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(screen.queryAllByText("Trade added")).toHaveLength(0);
  expect(screen.getAllByText("The trade was not added")).not.toHaveLength(0);
});
