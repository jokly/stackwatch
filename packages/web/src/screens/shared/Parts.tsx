import type { PositionParts } from "@stackwatch/contract/assets";
import { ExternalLink } from "lucide-react";
import { quantity } from "../../format.ts";
import { IconButton } from "../../ui/Button.tsx";

/** What a position of a wallet is made of, for the `rowMore` of its table: a line for each part. */
export function Parts({ of, parts }: { of: string; parts: NonNullable<PositionParts> }) {
  return (
    <ul
      aria-label={`Where the ${of} is`}
      className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3 @4xl:w-fit @4xl:gap-x-6"
    >
      {parts.map(({ chain, qty, name, url }, i) => (
        <li
          key={i}
          className="col-span-3 grid min-h-9 grid-cols-subgrid items-center pointer-coarse:min-h-11"
        >
          <span className="truncate" title={name ?? undefined}>
            {chain}
            {name && <span className="text-ink-soft"> · {name}</span>}
          </span>
          <span className="text-right">{quantity(qty)}</span>
          {url && (
            <IconButton
              icon={ExternalLink}
              label={`Open the contract of ${name ?? of} on ${chain}`}
              href={url}
            />
          )}
        </li>
      ))}
    </ul>
  );
}
