import { ExternalLink, X } from "lucide-react";
import { type Unmatched, useDismissUnmatched } from "../../api/transfers.ts";
import { dateTime } from "../../format.ts";
import { IconButton } from "../../ui/Button.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { useToast } from "../../ui/Toaster.tsx";

/** What looks like a transfer in a wallet's history, but of no deposit or amount known. */
export function UnmatchedNotice({ unmatched }: { unmatched: Unmatched[] }) {
  if (unmatched.length === 0) return null;
  const many = unmatched.length > 1;
  return (
    <Notice
      tone="warn"
      title={`${unmatched.length} ${many ? "transactions look" : "transaction looks"} like a transfer`}
    >
      <p>
        Dollars or a share token moved, but it is not known into what deposit or how much. If it was
        a transfer, add it by hand, then dismiss it here.
      </p>
      <ul className="mt-1">
        {unmatched.map((one) => (
          <Transaction key={one.id} transaction={one} />
        ))}
      </ul>
    </Notice>
  );
}

function Transaction({ transaction }: { transaction: Unmatched }) {
  const { mutate, isPending } = useDismissUnmatched();
  const toast = useToast();
  const name = `${transaction.account}, ${dateTime(transaction.at)}`;
  return (
    <li className="flex items-center gap-1">
      <span className="grow text-ink">{name}</span>
      <IconButton
        icon={ExternalLink}
        label={`Open the transaction of ${name}`}
        href={transaction.url}
      />
      <IconButton
        icon={X}
        label={`Dismiss the transaction of ${name}`}
        busy={isPending}
        onClick={() =>
          mutate(transaction, {
            onError: (error) => toast.failed("The transaction was not dismissed", error.message),
          })
        }
      />
    </li>
  );
}
