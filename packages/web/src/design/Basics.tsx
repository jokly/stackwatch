import { useState } from "react";
import { PageHeader } from "../ui/AppShell.tsx";
import { cx } from "../ui/cx.ts";
import { Specimen } from "./Specimen.tsx";

interface Swatch {
  /** The whole class name: Tailwind finds it by its text. */
  fill: string;
  name: string;
  use: string;
}

const GROUPS: { title: string; note: string; swatches: Swatch[] }[] = [
  {
    title: "Surfaces and lines",
    note: "A higher surface is lighter. Most of a screen stays on the canvas.",
    swatches: [
      { fill: "bg-canvas", name: "canvas", use: "The page" },
      { fill: "bg-panel", name: "panel", use: "Set apart: a form, an opened row" },
      { fill: "bg-raised", name: "raised", use: "A dialog" },
      { fill: "bg-control", name: "control", use: "Hovered, selected, a menu" },
      { fill: "bg-line", name: "line", use: "Between rows" },
      { fill: "bg-edge", name: "edge", use: "The border of a control" },
    ],
  },
  {
    title: "Text",
    note: "Three steps. All of them are readable on every surface up to raised.",
    swatches: [
      { fill: "bg-ink", name: "ink", use: "Values, headings, the main button" },
      { fill: "bg-ink-soft", name: "ink-soft", use: "Labels, explanations" },
      { fill: "bg-ink-faint", name: "ink-faint", use: "Units, axes, placeholders" },
    ],
  },
  {
    title: "Accent",
    note: "The glow of a watch hand. Only what is live, selected or focused.",
    swatches: [
      { fill: "bg-lume", name: "lume", use: "The value line, focus, the current screen" },
      { fill: "bg-lume-wash", name: "lume-wash", use: "Behind it" },
    ],
  },
  {
    title: "Reserved",
    note: "Each has one meaning and never decorates. A sign, an icon or a word always stands next to it.",
    swatches: [
      { fill: "bg-gain", name: "gain", use: "Money went up" },
      { fill: "bg-loss", name: "loss", use: "Money went down, an error" },
      { fill: "bg-loss-wash", name: "loss-wash", use: "Behind an error" },
      { fill: "bg-warn", name: "warn", use: "Old, partial, does not add up" },
      { fill: "bg-warn-wash", name: "warn-wash", use: "Behind it" },
    ],
  },
  {
    title: "Parts of a whole",
    note: "For the allocation and the marks of assets. Any two can be told apart by a colour-blind reader. An asset keeps its colour when the prices move.",
    swatches: [
      { fill: "bg-series-1", name: "series-1", use: "The first asset" },
      { fill: "bg-series-2", name: "series-2", use: "The second" },
      { fill: "bg-series-3", name: "series-3", use: "The third" },
      { fill: "bg-series-4", name: "series-4", use: "The fourth" },
      { fill: "bg-series-5", name: "series-5", use: "The fifth" },
      { fill: "bg-series-6", name: "series-6", use: "The sixth" },
      { fill: "bg-series-other", name: "series-other", use: "All the rest" },
    ],
  },
];

const TYPE = [
  {
    name: "text-hero",
    className: "text-hero font-medium font-stretch-expanded",
    text: "$48,217.36",
    use: "The one number a screen starts with",
  },
  {
    name: "text-figure",
    className: "text-figure font-medium font-stretch-semi-expanded",
    text: "$12,704.43",
    use: "A total inside a screen",
  },
  {
    name: "text-title",
    className: "text-title font-semibold",
    text: "Stablecoins by protocol",
    use: "Headings",
  },
  {
    name: "text-lead",
    className: "text-lead font-medium",
    text: "Earned in 30 days",
    use: "A number with a label",
  },
  {
    name: "text-body",
    className: "text-body",
    text: "Average prices are incomplete until the history is loaded",
    use: "Everything else",
  },
  {
    name: "text-caption",
    className: "text-caption",
    text: "Snapshot 14:05, 23 min ago",
    use: "Second lines. Nothing is smaller",
  },
];

const STEPS = [
  { className: "w-1", name: "1", use: "Inside one thing" },
  { className: "w-2", name: "2", use: "Buttons in a row" },
  { className: "w-3", name: "3", use: "Columns of a table" },
  { className: "w-4", name: "4", use: "The edge of a phone, inside a panel" },
  { className: "w-6", name: "6", use: "Blocks of one section" },
  { className: "w-12", name: "12", use: "Between sections" },
];

const RADII = [
  { className: "rounded-mark", name: "mark", use: "Parts of a chart" },
  { className: "rounded-control", name: "control", use: "Buttons, fields, notices" },
  { className: "rounded-overlay", name: "overlay", use: "Dialogs, panels" },
];

export function Basics() {
  return (
    <>
      <PageHeader title="Colour, type and space" />
      {GROUPS.map((group) => (
        <Specimen key={group.title} title={group.title} note={group.note}>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
            {group.swatches.map((swatch) => (
              <ColourSwatch key={swatch.name} {...swatch} />
            ))}
          </ul>
        </Specimen>
      ))}
      <Specimen
        title="Type"
        note="Archivo, one family with a width axis. Large numbers are set wide, like the figures on a bezel; numbers in columns are set narrow, with digits of one width."
      >
        <ul>
          {TYPE.map((step) => (
            <li
              key={step.name}
              className="flex flex-col gap-x-6 gap-y-1 border-t border-line py-4 first:border-t-0 lg:flex-row lg:items-baseline lg:justify-between"
            >
              <span className={step.className}>{step.text}</span>
              <span className="shrink-0 text-caption text-ink-faint lg:text-right">
                <code>{step.name}</code>
                <br />
                {step.use}
              </span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 grid max-w-md grid-cols-2 gap-x-8 gap-y-2 border-t border-line pt-4">
          <dt className="text-ink-soft">As in a text</dt>
          <dt className="text-ink-soft">
            In a column, <code>num</code>
          </dt>
          <dd>
            $104,312.50
            <br />
            $21,111.11
          </dd>
          <dd className="num">
            $104,312.50
            <br />
            $21,111.11
          </dd>
        </dl>
      </Specimen>
      <Specimen title="Space" note="Tailwind's scale of 4px. These steps are enough for a screen.">
        <ul className="flex flex-col gap-3">
          {STEPS.map((step) => (
            <li key={step.name} className="flex items-center gap-4">
              <code className="w-6 text-right text-caption text-ink-faint">{step.name}</code>
              <span className="w-12">
                <span className={cx("block h-4 rounded-mark bg-ink-soft", step.className)} />
              </span>
              {step.use}
            </li>
          ))}
        </ul>
      </Specimen>
      <Specimen
        title="Shape"
        note="A radius grows with the size of the thing. Surfaces have no shadow; only what floats over the page does."
      >
        <ul className="flex flex-wrap gap-6">
          {RADII.map((radius) => (
            <li key={radius.name}>
              <span
                className={cx("block h-16 w-28 border border-edge bg-panel", radius.className)}
              />
              <code className="mt-2 block">{radius.name}</code>
              <span className="text-caption text-ink-faint">{radius.use}</span>
            </li>
          ))}
        </ul>
      </Specimen>
    </>
  );
}

function ColourSwatch({ fill, name, use }: Swatch) {
  // Read from the theme itself, so that the page cannot disagree with styles.css.
  const [value] = useState(() =>
    getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`),
  );
  return (
    <li className="min-w-0">
      <span className={cx("block h-14 rounded-control border border-line", fill)} />
      <code className="mt-2 block font-medium">{name}</code>
      <span className="block text-caption text-ink-soft">{use}</span>
      {value.startsWith("oklch") && (
        <span className="num block text-caption text-ink-faint">{value}</span>
      )}
    </li>
  );
}
