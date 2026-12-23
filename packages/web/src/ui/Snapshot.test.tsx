import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SnapshotStatus } from "./Snapshot.tsx";

const TAKEN = Date.UTC(2026, 11, 15, 14, 5);
const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers({ now: TAKEN + 23 * MINUTE });
});
afterEach(() => {
  vi.useRealTimers();
});

const said = () =>
  `${screen.getByRole("status").textContent}: ${screen.getByRole("time").textContent}`;

it("grows old on an open screen and says when the next snapshot has not come", () => {
  render(<SnapshotStatus takenAt={TAKEN} onRefresh={() => undefined} />);
  expect(said()).toBe("Snapshot: 14:05, 23 min ago");

  act(() => {
    vi.advanceTimersByTime(60 * MINUTE);
  });
  expect(said()).toBe("Snapshot is late: 14:05, 1 h ago");
});

it("says that a part of the snapshot is carried over", () => {
  render(<SnapshotStatus takenAt={TAKEN} partial onRefresh={() => undefined} />);
  expect(said()).toBe("Partial snapshot: 14:05, 23 min ago");
});
