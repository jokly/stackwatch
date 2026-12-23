import type { ReactNode } from "react";
import { Section } from "../ui/Section.tsx";

interface SpecimenProps {
  title: string;
  /** The file in `packages/web/src/ui`. */
  from?: string;
  /** When to use it, and when not. */
  note: ReactNode;
  children: ReactNode;
}

/** One entry of the design page: what it is, when to use it, how it looks. */
export function Specimen({ title, from, note, children }: SpecimenProps) {
  return (
    <Section
      title={title}
      actions={from !== undefined && <code className="text-caption text-ink-faint">{from}</code>}
      className="mt-12 first-of-type:mt-0"
    >
      <p className="mb-5 max-w-prose text-ink-soft">{note}</p>
      {children}
    </Section>
  );
}

/** Variants of one thing, side by side, each with its name. */
export function Variant({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <span className="text-caption text-ink-faint">{name}</span>
      {children}
    </div>
  );
}
