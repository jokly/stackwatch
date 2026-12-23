import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { assetsQuery } from "../../api/assets.ts";
import { latestSnapshotQuery } from "../../api/snapshots.ts";
import { quantity } from "../../format.ts";
import { Button } from "../../ui/Button.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Empty } from "../../ui/Section.tsx";
import { AssetsHeader } from "../shared/AssetsHeader.tsx";
import { IncompleteHistory } from "../shared/HistoryProgress.tsx";
import { NoSnapshot, SnapshotNotice, SnapshotStatus } from "../shared/Snapshot.tsx";
import { type Asset, AssetsTable } from "./AssetsTable.tsx";

export function AssetsScreen() {
  const snapshot = useQuery(latestSnapshotQuery);
  const assets = useQuery(assetsQuery);
  const failed = [snapshot, assets].find((query) => query.isError);

  return (
    <>
      <AssetsHeader>
        <SnapshotStatus />
      </AssetsHeader>
      {failed && (
        <div className="mb-6">
          <Notice
            tone="error"
            title="Could not load the assets"
            action={
              <Button
                size="sm"
                busy={snapshot.isFetching || assets.isFetching}
                onClick={() => {
                  void snapshot.refetch();
                  void assets.refetch();
                }}
              >
                Try again
              </Button>
            }
          >
            {failed.error?.message}
          </Notice>
        </div>
      )}
      <SnapshotNotice />
      {snapshot.data?.snapshot === null ? (
        <NoSnapshot />
      ) : (
        <>
          {assets.data && <TradesNotices {...assets.data} />}
          {assets.data?.assets.length === 0 ? (
            <Empty title="No assets in the last snapshot">
              Coins on your exchanges, in your wallets and in the manual balances appear here with
              the next one.
            </Empty>
          ) : (
            (assets.data || assets.isPending) && (
              <AssetsTable assets={assets.data?.assets ?? []} loading={assets.isPending} />
            )
          )}
        </>
      )}
    </>
  );
}

/** Where the trades do not stand behind the average prices and the PnL. */
function TradesNotices({ historyComplete, assets }: { historyComplete: boolean; assets: Asset[] }) {
  const different = assets.filter((asset) => asset.tradesQty !== null);
  const navigate = useNavigate();
  return (
    <>
      {!historyComplete && <IncompleteHistory />}
      {different.length > 0 && (
        <div className="mb-6">
          <Notice tone="warn" title="Some quantities differ from the trades">
            <ul className="num">
              {different.map(({ asset, qty, tradesQty }) => (
                <li key={asset} className="flex flex-wrap items-center gap-x-2">
                  <span>
                    You hold {quantity(qty)} {asset}, the trades add up to{" "}
                    {quantity(tradesQty ?? "0")}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void navigate({ to: "/assets/trades", search: { asset }, hash: "moves" })
                    }
                  >
                    Deposits and withdrawals of {asset}
                  </Button>
                </li>
              ))}
            </ul>
            <p className="mt-1">
              Deposits, withdrawals and Convert are not trades; the interest an exchange pays counts
              by itself. If a coin came from elsewhere, add its buy on the “Trades” tab, or a reward
              if it came for nothing (an airdrop, Launchpool). PnL counts what you hold at the
              average price of the trades, but not what a wallet has on top of them.
            </p>
          </Notice>
        </div>
      )}
    </>
  );
}
