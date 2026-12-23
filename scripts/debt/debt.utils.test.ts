import { describe, expect, it } from "vitest";

import { compare, formatList, growth, key, lowered, parseList, type Counts } from "./debt.utils.ts";

const counts = (entries: [rule: string, file: string, count: number][]): Counts =>
  new Map(entries.map(([rule, file, count]) => [key(rule, file), count]));

describe("the list file", () => {
  it("reads lines, skips comments and blank lines, keeps spaces in a path", () => {
    const list = parseList("# a comment\n\nany 2 a.ts\nfile-size 512 dir/with space.ts\n");
    expect(list).toEqual(
      counts([
        ["any", "a.ts", 2],
        ["file-size", "dir/with space.ts", 512],
      ]),
    );
  });

  it("refuses a broken line or a zero count, naming the line", () => {
    expect(() => parseList("any a.ts")).toThrow(/line 1/);
    expect(() => parseList("# c\nany 0 a.ts")).toThrow(/line 2: a count is at least 1/);
  });

  it("writes sorted lines that read back the same, without zero counts", () => {
    const written = formatList(
      counts([
        ["lint-disable", "b.ts", 1],
        ["any", "z.ts", 3],
        ["any", "a.ts", 0],
      ]),
    );
    expect(written.split("\n").filter((l) => !l.startsWith("#"))).toEqual([
      "any 3 z.ts",
      "lint-disable 1 b.ts",
      "",
    ]);
    expect(parseList(written)).toEqual(
      counts([
        ["any", "z.ts", 3],
        ["lint-disable", "b.ts", 1],
      ]),
    );
  });
});

describe("the code against the list", () => {
  it("passes when they match", () => {
    expect(compare(counts([["any", "a.ts", 2]]), counts([["any", "a.ts", 2]]))).toEqual([]);
  });

  it("fails new debt: a file not listed, or more than listed", () => {
    const problems = compare(
      counts([["any", "a.ts", 1]]),
      counts([
        ["any", "a.ts", 2],
        ["any", "b.ts", 1],
      ]),
    );
    expect(problems.map((p) => [p.text, p.over])).toEqual([
      ["any a.ts: 2 found, the list allows 1", true],
      ["any b.ts: 1 found, the list allows 0", true],
    ]);
  });

  it("fails a stale line, so the list follows every fix down", () => {
    const problems = compare(
      counts([
        ["any", "a.ts", 3],
        ["file-size", "b.ts", 500],
      ]),
      counts([["any", "a.ts", 1]]),
    );
    expect(problems.map((p) => [p.text, p.over])).toEqual([
      ["any a.ts: 1 left, lower its line from 3 to 1", false],
      ["file-size b.ts: fixed, remove its line from the list", false],
    ]);
  });
});

// Files deleted or renamed away in these cases.
const gone = (file: string) => file.startsWith("old");

describe("the list against the base", () => {
  it("fails a raised line", () => {
    expect(growth(counts([["any", "a.ts", 3]]), counts([["any", "a.ts", 2]]), gone)).toEqual([
      "any a.ts: raised from 2 to 3: the list only shrinks",
    ]);
  });

  it("fails a new line, even when another one was lowered or fixed", () => {
    expect(
      growth(
        counts([
          ["file-size", "a.ts", 900],
          ["file-size", "new.ts", 500],
        ]),
        counts([
          ["file-size", "a.ts", 1000],
          ["file-size", "fixed.ts", 600],
        ]),
        gone,
      ),
    ).toEqual(["file-size new.ts: a new line: fix the code instead, the list only shrinks"]);
  });

  it("allows a renamed file's line, no larger, and a lowered one", () => {
    const renamed = growth(
      counts([["file-size", "new.ts", 500]]),
      counts([["file-size", "old.ts", 500]]),
      gone,
    );
    expect(renamed).toEqual([]);
    const larger = growth(
      counts([["file-size", "new.ts", 501]]),
      counts([["file-size", "old.ts", 500]]),
      gone,
    );
    expect(larger).toHaveLength(1);
    expect(growth(counts([["any", "a.ts", 1]]), counts([["any", "a.ts", 2]]), gone)).toEqual([]);
  });

  it("carries one old line to one new file only", () => {
    const split = growth(
      counts([
        ["file-size", "new-a.ts", 450],
        ["file-size", "new-b.ts", 450],
      ]),
      counts([["file-size", "old.ts", 900]]),
      gone,
    );
    expect(split).toEqual([
      "file-size new-b.ts: a new line: fix the code instead, the list only shrinks",
    ]);
  });
});

describe("--update", () => {
  it("lowers lines and removes fixed ones, never adds or raises", () => {
    const next = lowered(
      counts([
        ["any", "a.ts", 3],
        ["any", "fixed.ts", 1],
        ["any", "same.ts", 2],
      ]),
      counts([
        ["any", "a.ts", 1],
        ["any", "same.ts", 5],
        ["any", "new.ts", 1],
      ]),
      gone,
    );
    expect(next).toEqual(
      counts([
        ["any", "a.ts", 1],
        ["any", "same.ts", 2],
      ]),
    );
  });

  it("carries a renamed file's line to its new path, no larger", () => {
    const listed = counts([["file-size", "old.ts", 500]]);
    expect(lowered(listed, counts([["file-size", "new.ts", 480]]), gone)).toEqual(
      counts([["file-size", "new.ts", 480]]),
    );
    expect(lowered(listed, counts([["file-size", "new.ts", 520]]), gone)).toEqual(new Map());
  });
});
