import { type KeyboardEvent, type PointerEvent, useCallback, useState } from "react";

/** The width of the place of a chart. A ref, not an effect: the place may come with a later draw. */
export function useWidth() {
  const [width, setWidth] = useState(720);
  const measure = useCallback((box: HTMLDivElement) => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return [width, measure] as const;
}

/**
 * Which point of a chart a pointer, a finger or the arrow keys read; null when none, and the chart
 * tells of its last one. `nearest`: the point nearest to a place across the plot, from its left.
 */
export function useReading(count: number, nearest: (x: number) => number) {
  const [active, setActive] = useState<number | null>(null);
  const last = count - 1;
  // The period may have changed to a shorter one under a resting pointer.
  const index = active === null ? null : Math.min(active, last);

  function read(event: PointerEvent) {
    setActive(nearest(event.clientX - event.currentTarget.getBoundingClientRect().left));
  }

  function move(event: KeyboardEvent) {
    const from = index ?? last;
    const page = Math.max(1, Math.round(count / 10));
    const to = {
      ArrowLeft: from - 1,
      ArrowDown: from - 1,
      ArrowRight: from + 1,
      ArrowUp: from + 1,
      PageDown: from - page,
      PageUp: from + page,
      Home: 0,
      End: last,
    }[event.key];
    if (event.key === "Escape") setActive(null);
    if (to === undefined) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, to)));
  }

  const stop = () => setActive(null);
  return {
    /** Null: none is read. */
    index,
    /** For what is a `slider`: the `svg`, or what lies over a canvas. */
    handlers: {
      tabIndex: 0,
      onPointerDown: read,
      onPointerMove: read,
      onPointerLeave: stop,
      onKeyDown: move,
      onBlur: stop,
    },
  };
}
