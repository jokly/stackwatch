import type { PositionParts } from "@stackwatch/contract/assets";
import { ExternalLink } from "lucide-react";
import { quantity } from "../../format.ts";
import { IconButton } from "../../ui/Button.tsx";

/**
 * On which chains a position of a wallet lies, and its contracts there: lines for the `name` of an
 * `Asset`. One part is the whole of it, so only several tell how much each has.
 */
export function Parts({ of, parts }: { of: string; parts: PositionParts }) {
  return parts?.map(({ chain, qty, name, url }, i) => (
    <span key={i} className="flex items-center">
      <span className="min-w-0 wrap-anywhere">
        {[chain, name, parts.length > 1 && quantity(qty)].filter(Boolean).join(" · ")}
      </span>
      {url && (
        <IconButton
          icon={ExternalLink}
          label={`Open the contract of ${name ?? of} on ${chain}`}
          href={url}
        />
      )}
    </span>
  ));
}
