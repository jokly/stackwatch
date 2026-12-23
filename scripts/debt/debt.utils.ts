/**
 * The debt list's logic, without files or processes. A list maps "rule file"
 * to how many violations of the rule the file may still have; it only shrinks.
 */

/** `rule\tfile` → count. */
export type Counts = Map<string, number>;

export const key = (rule: string, file: string) => `${rule}\t${file}`;

function split(k: string): [rule: string, file: string] {
  const at = k.indexOf("\t");
  return [k.slice(0, at), k.slice(at + 1)];
}

/** Reads `rule count file` lines; `#` starts a comment. Throws on a broken line. */
export function parseList(text: string): Counts {
  const counts: Counts = new Map();
  text.split("\n").forEach((raw, index) => {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) return;
    const match = /^(\S+) (\d+) (.+)$/.exec(line);
    if (!match) throw new Error(`debt.list line ${index + 1}: expected "rule count file": ${raw}`);
    const [, rule = "", count = "0", file = ""] = match;
    if (Number(count) < 1) throw new Error(`debt.list line ${index + 1}: a count is at least 1`);
    counts.set(key(rule, file), Number(count));
  });
  return counts;
}

const HEADER = `# Old violations the checks still allow: "rule count file". This list only
# shrinks. Fixed one, or renamed a listed file? node scripts/debt/debt.ts --update
# Never add a line to get past the check: fix the code instead.
`;

export function formatList(counts: Counts): string {
  const lines = [...counts]
    .filter(([, count]) => count > 0)
    .map(([k, count]) => {
      const [rule, file] = split(k);
      return { rule, file, count };
    })
    // Code-unit order, as `sort()`: the same on every machine, whatever the locale.
    .toSorted((a, b) => (a.rule === b.rule ? (a.file < b.file ? -1 : 1) : a.rule < b.rule ? -1 : 1))
    .map(({ rule, file, count }) => `${rule} ${count} ${file}`);
  return `${HEADER}${lines.join("\n")}\n`;
}

export interface Problem {
  rule: string;
  file: string;
  /** What is wrong, one line. */
  text: string;
  /** More than listed: the violations themselves are worth showing. */
  over: boolean;
}

/** The list against what is in the code now: above it is new debt, below it is a stale line. */
export function compare(listed: Counts, current: Counts): Problem[] {
  const problems: Problem[] = [];
  for (const k of [...new Set([...listed.keys(), ...current.keys()])].toSorted()) {
    const allowed = listed.get(k) ?? 0;
    const found = current.get(k) ?? 0;
    const [rule, file] = split(k);
    if (found > allowed)
      problems.push({
        rule,
        file,
        over: true,
        text: `${rule} ${file}: ${found} found, the list allows ${allowed}`,
      });
    else if (found < allowed)
      problems.push({
        rule,
        file,
        over: false,
        text:
          found === 0
            ? `${rule} ${file}: fixed, remove its line from the list`
            : `${rule} ${file}: ${found} left, lower its line from ${allowed} to ${found}`,
      });
  }
  return problems;
}

/**
 * Lines that moved with their file: a line of `from` whose file is gone, paired
 * with a line of `to` for a file `from` does not list, same rule, no larger
 * count. Each old line carries over to one new file at most.
 */
function moves(from: Counts, to: Counts, gone: (file: string) => boolean): Map<string, string> {
  const left = [...from.keys()].filter((k) => !to.has(k) && gone(split(k)[1])).toSorted();
  const moved = new Map<string, string>();
  for (const k of [...to.keys()].filter((added) => !from.has(added)).toSorted()) {
    const old = left.find(
      (o) => split(o)[0] === split(k)[0] && (from.get(o) ?? 0) >= (to.get(k) ?? 0),
    );
    if (old === undefined) continue;
    moved.set(k, old);
    left.splice(left.indexOf(old), 1);
  }
  return moved;
}

/**
 * The list against the base's: no line grows, and a new line only carries
 * over the line of a file that is gone (renamed or moved).
 */
export function growth(listed: Counts, base: Counts, gone: (file: string) => boolean): string[] {
  const moved = moves(base, listed, gone);
  const problems: string[] = [];
  for (const [k, count] of listed) {
    const [rule, file] = split(k);
    const was = base.get(k);
    if (was === undefined && !moved.has(k))
      problems.push(`${rule} ${file}: a new line: fix the code instead, the list only shrinks`);
    else if (was !== undefined && count > was)
      problems.push(`${rule} ${file}: raised from ${was} to ${count}: the list only shrinks`);
  }
  return problems;
}

/**
 * The list lowered to what is left: lines only go down or away. The one
 * exception: a renamed or moved file takes its line along, no larger.
 */
export function lowered(listed: Counts, current: Counts, gone: (file: string) => boolean): Counts {
  const next: Counts = new Map();
  for (const [k, allowed] of listed) {
    const count = Math.min(allowed, current.get(k) ?? 0);
    if (count > 0) next.set(k, count);
  }
  for (const [k] of moves(listed, current, gone)) next.set(k, current.get(k) ?? 0);
  return next;
}
