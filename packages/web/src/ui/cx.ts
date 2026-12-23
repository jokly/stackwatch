/** Joins class names, skipping the conditions that did not hold. */
export const cx = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(" ");
