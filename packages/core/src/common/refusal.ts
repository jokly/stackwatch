/** What is wrong with the values a person gave, by the name of the value: for the fields of a form. */
export type Faults = Record<string, string>;

/** The rules do not allow it. The message is for the user. */
export class Refusal extends Error {
  override name = "Refusal";
  readonly faults: Faults;
  constructor(message: string, faults: Faults = {}) {
    super(message);
    this.faults = faults;
  }
}

/** Throws a `Refusal` with every fault at once, or nothing when each value is right. */
export function refuseFaults(found: Record<string, string | null>): void {
  const faults = Object.entries(found).flatMap(([name, fault]) => (fault ? [[name, fault]] : []));
  if (faults.length > 0)
    throw new Refusal(faults.map(([, fault]) => fault).join(". "), Object.fromEntries(faults));
}
