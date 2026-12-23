import type { Portfolio } from "@stackwatch/contract/portfolio";
import { Asset } from "../../ui/Asset.tsx";
import { DataTable } from "../../ui/DataTable.tsx";
import { Hint } from "../../ui/Hint.tsx";
import { Change } from "../../ui/Money.tsx";
import { Empty, Section } from "../../ui/Section.tsx";

type Summary = NonNullable<Portfolio["portfolio"]>;
type Part = NonNullable<Summary["earned24hParts"]>[number];

/** The largest moves; the rest is put away under one row, when there is more than one of it. */
const SHOWN = 5;

/** What "Earned 24h" is made of, as the server has put it in order. */
export function EarnedParts({ earned, earned24hParts: parts }: Summary) {
  return (
    <Section
      title="Earned 24h by asset"
      hint={
        <Hint about="what earned 24h is made of">
          How much the PnL of each coin has moved, and what each deposit has brought. Together they
          are “Earned 24h”.
        </Hint>
      }
    >
      {earned["24h"] === null ? (
        <Empty title="No snapshot from 24 hours ago, so nothing to compare with yet" />
      ) : parts === null ? (
        <Empty title="Not known, as “Earned 24h”: its mark says why" />
      ) : parts.length === 0 ? (
        <Empty title="Nothing has moved by a cent in 24 hours" />
      ) : (
        <DataTable
          label="Earned 24h by asset"
          columns={[
            {
              key: "asset",
              header: "Asset",
              cell: ({ asset, protocol }: Part) => (
                <Asset symbol={asset} name={protocol ?? undefined} />
              ),
            },
            { key: "usd", header: "24h", cell: ({ usd }: Part) => <Change value={usd} /> },
          ]}
          rows={parts}
          rowKey={({ asset, protocol }) => `${asset} ${protocol ?? ""}`}
          rowName={({ asset, protocol }) => (protocol ? `${asset} in ${protocol}` : asset)}
          collapse={{
            is: (part) => parts.length > SHOWN + 1 && parts.indexOf(part) >= SHOWN,
            why: "Smaller moves",
          }}
        />
      )}
    </Section>
  );
}
