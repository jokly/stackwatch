import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { ValueChart } from "./ValueChart.tsx";

const at = (hour: number) => Date.UTC(2026, 11, 15, hour, 5);
const POINTS = [
  { at: at(10), value: "100" },
  { at: at(11), value: "110", partial: true },
  { at: at(12), value: "105" },
];

it("is read point by point with the arrow keys, from the last one", async () => {
  render(<ValueChart label="Portfolio value" points={POINTS} />);
  const chart = screen.getByRole("slider", { name: "Portfolio value" });
  const said = () => chart.getAttribute("aria-valuetext");
  expect(said()).toBe("Dec 15, 2026, 12:05: $105.00");

  await userEvent.tab();
  await userEvent.keyboard("{ArrowLeft}");
  expect(said()).toBe("Dec 15, 2026, 11:05: $110.00, partly carried over");
  await userEvent.keyboard("{ArrowLeft}{ArrowLeft}{ArrowLeft}");
  expect(said()).toBe("Dec 15, 2026, 10:05: $100.00");
  await userEvent.keyboard("{Escape}");
  expect(said()).toBe("Dec 15, 2026, 12:05: $105.00");
});

it("says why one snapshot gives no line", () => {
  render(<ValueChart label="Portfolio value" points={POINTS.slice(0, 1)} />);
  expect(screen.queryByRole("slider")).toBeNull();
  expect(screen.getByText("Not enough snapshots for a line")).toBeTruthy();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("takes the width of its place also when the line appears later", () => {
  const observed: Element[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      report: (entries: { contentRect: { width: number } }[]) => void;
      constructor(report: (entries: { contentRect: { width: number } }[]) => void) {
        this.report = report;
      }
      observe(element: Element) {
        observed.push(element);
        this.report([{ contentRect: { width: 358 } }]);
      }
      disconnect() {
        observed.pop();
      }
    },
  );
  const { rerender, unmount } = render(<ValueChart label="Value" points={POINTS.slice(0, 1)} />);
  rerender(<ValueChart label="Value" points={POINTS} />);
  expect(screen.getByRole("slider").getAttribute("width")).toBe("358");
  unmount();
  expect(observed).toEqual([]);
});
