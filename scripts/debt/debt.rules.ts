/**
 * What the debt list counts, and what to do instead. Counts are per file, so
 * an edit higher up in a file does not break the list.
 */

/** oxlint codes from `oxlint.json`, by the rule name the list uses. */
export const OXLINT_RULES: Record<string, string> = {
  "eslint(max-lines)": "file-size",
  "typescript(no-explicit-any)": "any",
};

/** Rules counted from the text of tracked and new source files. */
export const TEXT_RULES: readonly { rule: string; pattern: RegExp }[] = [
  // Built from parts: this file must not count itself.
  { rule: "lint-disable", pattern: new RegExp(["(?:ox|es)lint", "disable"].join("-"), "g") },
  {
    rule: "ts-suppress",
    pattern: new RegExp(["@ts", "(?:ignore|expect-error|nocheck)"].join("-"), "g"),
  },
];

export const HINTS: Record<string, string> = {
  "file-size":
    "Split the file: a module per concern, named for what it holds. Limit 400 lines, tests 800, blank lines not counted. A listed file's count is its size: it may not grow.",
  any: "Give it a type: a real one, or `unknown` checked with a zod schema.",
  "lint-disable":
    "Fix what the linter found instead of silencing it. If the rule is wrong for the whole repo, change .oxlintrc.json.",
  "ts-suppress": "Fix the type error instead of suppressing it.",
};

/** Source files the text rules read. */
export const SOURCE = /\.(?:ts|tsx|mts|cts|js|mjs|cjs)$/;
