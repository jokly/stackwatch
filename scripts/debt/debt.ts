/**
 * The debt list: old violations the checks still allow, per rule and file, in
 * `scripts/debt/debt.list`. New code adds none, and the list only shrinks.
 *
 *   node scripts/debt/debt.ts                the code against the list
 *   node scripts/debt/debt.ts --base <ref>   also: the list did not grow since <ref>
 *   node scripts/debt/debt.ts --update       lower the list to what is left
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { HINTS, OXLINT_RULES, SOURCE, TEXT_RULES } from "./debt.rules.ts";
import { compare, formatList, growth, key, lowered, parseList, type Counts } from "./debt.utils.ts";

const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const LIST = "scripts/debt/debt.list";

const { values } = parseArgs({
  options: { base: { type: "string" }, update: { type: "boolean", default: false } },
});

/** What each rule found in each file, by `rule\tfile`, and on which lines. */
const found = new Map<string, { count: number; lines: number[] }>();
function add(rule: string, file: string, count: number, line?: number) {
  const k = key(rule, file);
  const was = found.get(k) ?? { count: 0, lines: [] };
  found.set(k, {
    count: was.count + count,
    lines: line === undefined ? was.lines : [...was.lines, line],
  });
}

interface Diagnostic {
  code: string;
  message: string;
  filename: string;
  labels?: { span?: { line?: number } }[];
}

const lint = spawnSync(
  join(root, "node_modules/.bin/oxlint"),
  ["-c", "scripts/debt/oxlint.json", "-f", "json"],
  { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);
if (lint.error) throw lint.error;
let diagnostics: Diagnostic[];
try {
  ({ diagnostics } = JSON.parse(lint.stdout) as { diagnostics: Diagnostic[] });
} catch {
  console.log(`debt: oxlint exited with ${lint.status} and no report:\n${lint.stderr}`);
  process.exit(1);
}
for (const d of diagnostics) {
  const rule = OXLINT_RULES[d.code];
  // A parse error and the like: the lint step reports it.
  if (rule === undefined) continue;
  if (rule === "file-size") {
    // A big file counts its lines: a listed one may not grow.
    const lines = /\((\d+)\)/.exec(d.message)?.[1];
    if (lines === undefined) throw new Error(`debt: no line count in "${d.message}"`);
    add(rule, d.filename, Number(lines));
  } else add(rule, d.filename, 1, d.labels?.[0]?.span?.line);
}

const files = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  },
)
  .split("\0")
  .filter((file) => SOURCE.test(file) && existsSync(join(root, file)));
for (const file of files) {
  const text = readFileSync(join(root, file), "utf8");
  for (const { rule, pattern } of TEXT_RULES)
    for (const match of text.matchAll(pattern))
      add(rule, file, 1, text.slice(0, match.index).split("\n").length);
}

const current: Counts = new Map([...found].map(([k, { count }]) => [k, count]));
const gone = (file: string) => !existsSync(join(root, file));
const listed = parseList(
  existsSync(join(root, LIST)) ? readFileSync(join(root, LIST), "utf8") : "",
);

if (values.update) {
  writeFileSync(join(root, LIST), formatList(lowered(listed, current, gone)));
  console.log(`debt: ${LIST} lowered to what is left`);
  process.exit(0);
}

const out: string[] = [];
const problems = compare(listed, current);
const hinted = new Set<string>();
for (const p of problems) {
  if (!p.over) {
    out.push(p.text);
    continue;
  }
  const lines = found.get(key(p.rule, p.file))?.lines ?? [];
  out.push(
    lines.length > 0 ? `${p.text}, line${lines.length > 1 ? "s" : ""} ${lines.join(", ")}` : p.text,
  );
  if (!hinted.has(p.rule)) out.push(`  ${HINTS[p.rule] ?? ""}`);
  hinted.add(p.rule);
}

if (values.base !== undefined) {
  const shown = spawnSync("git", ["show", `${values.base}:${LIST}`], {
    cwd: root,
    encoding: "utf8",
  });
  // No list at the base: it starts here, nothing to grow from.
  if (shown.status === 0) out.push(...growth(listed, parseList(shown.stdout), gone));
}

if (out.length > 0) {
  console.log(out.join("\n"));
  if (problems.some((p) => !p.over))
    console.log(
      "Lower the list to what is left (a renamed file takes its line along): node scripts/debt/debt.ts --update",
    );
  process.exit(1);
}
