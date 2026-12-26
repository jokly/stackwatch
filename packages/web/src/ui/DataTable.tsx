import { useRender } from "@base-ui/react/use-render";
import { ArrowDown, ArrowDownUp, ArrowUp, ChevronDown } from "lucide-react";
import { Fragment, useState, type MouseEvent, type ReactElement, type ReactNode } from "react";
import { IconButton } from "./Button.tsx";
import { cx } from "./cx.ts";
import { Dash } from "./Money.tsx";
import { Select } from "./Select.tsx";
import { Skeleton } from "./Section.tsx";
import { sortRows, type Sort, type SortValue } from "./sortRows.ts";

export interface Column<Row> {
  key: string;
  header: string;
  /** A Hint next to the header, and to the name of a `detail`. */
  hint?: ReactNode;
  /** Null is a Dash in the table, and leaves a `detail` out of the row's details. */
  cell: (row: Row) => ReactNode;
  /** Makes the column sortable: by size, a `text` column from A. Null is last both ways. */
  sort?: (row: Row) => SortValue;
  /** Words; a number is on the right, so that its digits line up. The first column is words. */
  text?: boolean;
  /** Where the table is narrow the column moves into the row's details, opened by a button. */
  detail?: boolean;
  /** In the last row. */
  total?: ReactNode;
}

interface DataTableProps<Row> {
  /** What the table lists, for a screen reader: `Assets`. */
  label: string;
  /** The first one names the row and is never a `detail`. Two or three may stay on a phone. */
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /** The name of a row in words: `Bitcoin`. */
  rowName: (row: Row) => string;
  defaultSort?: Sort;
  /**
   * What can be done with a row, an IconButton or two: at its end, where the table is narrow in its
   * details. Null for a row with nothing to do.
   */
  rowAction?: (row: Row) => ReactNode;
  /**
   * More of a row than its columns, opened under it at any width, after the details. Null for a row
   * with nothing more: where the table is wide it has no button.
   */
  rowMore?: (row: Row) => ReactNode;
  /** Where a row leads, the router's link: `<Link to="/assets/coin/$asset" … />`. The whole row is pressed. */
  rowLink?: (row: Row) => ReactElement;
  /** The rows are not there yet: shows this many places for them. */
  loadingRows?: number;
  /** Rows put away under one, "Hidden (3)", until it is pressed; `why` they are: `Under $1`. */
  collapse?: { is: (row: Row) => boolean; why: string };
  /** A heading over each run of rows that have the same one, in the order they come: their day. */
  group?: (row: Row) => string;
}

/** In full from 56rem of its own width, whatever the screen. */
const WIDE_CELL = "hidden @4xl:table-cell";

/** A column starts with its numbers from the largest, its text from A. */
const firstSort = <Row,>(column: Column<Row>): Sort => ({
  key: column.key,
  direction: column.text ? "asc" : "desc",
});

export function DataTable<Row>({
  label,
  columns: given,
  rows,
  rowKey,
  rowName,
  defaultSort,
  rowAction,
  rowMore,
  rowLink,
  loadingRows = 0,
  collapse,
  group,
}: DataTableProps<Row>) {
  const columns = given.map((column, i) => (i === 0 ? { ...column, text: true } : column));
  const [sort, setSort] = useState(defaultSort);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [uncollapsed, setUncollapsed] = useState(false);

  const collapsed = collapse ? rows.filter(collapse.is) : [];
  const listed = uncollapsed ? rows : rows.filter((row) => !collapsed.includes(row));
  const sorted = columns.find((column) => column.key === sort?.key);
  const shown =
    sort && sorted?.sort
      ? sortRows(listed, sorted.sort, { direction: sort.direction, text: sorted.text ?? false })
      : listed;
  const details = columns.filter((column) => column.detail);
  const hasMore = rows.some((row) => Boolean(rowMore?.(row)));
  const canOpen = details.length > 0 || hasMore;
  /** Of the buttons: a wide table has nothing else to open. */
  const openCell = cx("w-11", !hasMore && "@4xl:hidden");
  const hasTotal = columns.some((column) => column.total !== undefined);

  /** The same column again: the other way. */
  function sortBy(column: Column<Row>) {
    if (sort?.key !== column.key) setSort(firstSort(column));
    else setSort({ ...sort, direction: sort.direction === "asc" ? "desc" : "asc" });
  }

  function toggle(key: string) {
    const next = new Set(opened);
    if (!next.delete(key)) next.add(key);
    setOpened(next);
  }

  return (
    <div className="@container">
      {details.some((column) => column.sort) && sort && (
        <SortPicker columns={columns} sort={sort} onSort={setSort} />
      )}
      <table aria-busy={loadingRows > 0 || undefined} className="num w-full border-collapse">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                aria-sort={
                  sort?.key === column.key
                    ? sort.direction === "asc"
                      ? "ascending"
                      : "descending"
                    : undefined
                }
                className={cx(
                  "sticky top-0 z-1 h-10 bg-canvas pl-3 text-caption font-medium text-ink-soft first:pl-0",
                  column.text ? "text-left" : "text-right",
                  column.detail && WIDE_CELL,
                )}
              >
                {column.sort ? (
                  // Beside the button: a button cannot have another one in it.
                  <span className="inline-flex items-center gap-0.5">
                    <SortButton
                      column={column}
                      direction={sort?.key === column.key ? sort.direction : undefined}
                      onClick={() => sortBy(column)}
                    />
                    {column.hint}
                  </span>
                ) : (
                  <Header header={column.header} hint={column.hint} />
                )}
              </th>
            ))}
            {rowAction && <td className={cx("sticky top-0 z-1 w-px bg-canvas", WIDE_CELL)} />}
            {canOpen && <td className={cx("sticky top-0 z-1 bg-canvas", openCell)} />}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: loadingRows }, (_, i) => (
            <tr key={i} className="border-t border-line">
              {columns.map((column, c) => (
                <td
                  key={column.key}
                  className={cx("h-14 pl-3 first:pl-0", column.detail && WIDE_CELL)}
                >
                  <Skeleton className={cx("h-4", c === 0 ? "w-28" : "ml-auto w-16")} />
                </td>
              ))}
              {rowAction && <td className={WIDE_CELL} />}
            </tr>
          ))}
          {shown.map((row, place) => {
            const key = rowKey(row);
            const open = opened.has(key);
            const more = rowMore?.(row);
            const heading = group?.(row);
            const before = shown[place - 1];
            return (
              <Fragment key={key}>
                {heading !== undefined && (before === undefined || group?.(before) !== heading) && (
                  <tr>
                    <td
                      colSpan={columns.length + 2}
                      className="h-10 pt-4 text-caption font-medium text-ink-soft"
                    >
                      {heading}
                    </td>
                  </tr>
                )}
                <tr
                  className="border-t border-line @4xl:hover:bg-panel"
                  data-link={rowLink && ""}
                  onClick={rowLink && pressLink}
                >
                  {columns.map((column, i) => {
                    const Cell = i === 0 ? "th" : "td";
                    const content = column.cell(row) ?? <Dash />;
                    return (
                      <Cell
                        key={column.key}
                        scope={i === 0 ? "row" : undefined}
                        className={cx(
                          "h-14 py-2 pl-3 font-normal first:pl-0",
                          column.text ? "text-left" : "text-right whitespace-nowrap",
                          column.detail && WIDE_CELL,
                        )}
                      >
                        {i === 0 && rowLink ? (
                          <RowLink render={rowLink(row)}>{content}</RowLink>
                        ) : (
                          content
                        )}
                      </Cell>
                    );
                  })}
                  {rowAction && (
                    <td className={cx("w-px text-right whitespace-nowrap", WIDE_CELL)}>
                      {rowAction(row)}
                    </td>
                  )}
                  {canOpen && (
                    <td className={cx("text-right", openCell)}>
                      {(details.length > 0 || more) && (
                        <button
                          type="button"
                          aria-expanded={open}
                          aria-label={`Details of ${rowName(row)}`}
                          onClick={() => toggle(key)}
                          className={cx(
                            "-mr-2 inline-flex size-11 items-center justify-center rounded-control text-ink-soft hover:text-ink",
                            !more && "@4xl:hidden",
                          )}
                        >
                          <ChevronDown
                            aria-hidden
                            className={cx("size-4 transition-transform", open && "rotate-180")}
                          />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
                {open && (
                  <tr className={cx(!more && "@4xl:hidden")}>
                    <td colSpan={columns.length + (rowAction ? 2 : 1)} className="pb-4">
                      {/* What is in it does not move the columns above. */}
                      <div className="contain-inline-size rounded-control bg-panel p-3.5">
                        {details.length > 0 && (
                          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 @4xl:hidden">
                            {details.map((column) => {
                              const value = column.cell(row);
                              return (
                                value !== null && (
                                  <div key={column.key}>
                                    <dt className="text-caption text-ink-soft">
                                      <Header header={column.header} hint={column.hint} />
                                    </dt>
                                    <dd>{value}</dd>
                                  </div>
                                )
                              );
                            })}
                          </dl>
                        )}
                        {more && (
                          <div className={cx(details.length > 0 && "mt-3 @4xl:mt-0")}>{more}</div>
                        )}
                      </div>
                      {rowAction && (
                        <div className="mt-2 flex justify-end @4xl:hidden">{rowAction(row)}</div>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {collapse && collapsed.length > 0 && (
            <tr className="border-t border-line">
              <td colSpan={columns.length + 2}>
                <button
                  type="button"
                  aria-expanded={uncollapsed}
                  onClick={() => setUncollapsed(!uncollapsed)}
                  className="-ml-2 inline-flex h-12 items-center gap-1.5 rounded-control px-2 text-ink-soft hover:text-ink"
                >
                  {uncollapsed ? "Hide" : "Hidden"} ({collapsed.length}){" "}
                  <span className="text-caption text-ink-faint">{collapse.why}</span>
                  <ChevronDown
                    aria-hidden
                    className={cx("size-4 transition-transform", uncollapsed && "rotate-180")}
                  />
                </button>
              </td>
            </tr>
          )}
        </tbody>
        {hasTotal && rows.length > 0 && (
          <tfoot>
            <tr className="border-t border-edge font-medium">
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cx(
                    "h-12 pl-3 first:pl-0",
                    column.text ? "text-left" : "text-right whitespace-nowrap",
                    column.detail && WIDE_CELL,
                  )}
                >
                  {column.total}
                </td>
              ))}
              {rowAction && <td className={WIDE_CELL} />}
              {canOpen && <td className={openCell} />}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/** The name of the row is the link: a keyboard and a screen reader find it there. */
function RowLink({ render, children }: { render: ReactElement; children: ReactNode }) {
  return useRender({ defaultTagName: "a", render, props: { className: "block", children } });
}

/**
 * A press elsewhere in the row is one on its link; not on what the row has to press itself. Not a
 * link stretched over the row: Safari has long not placed one in a row of a table.
 */
function pressLink({ target, currentTarget }: MouseEvent<HTMLTableRowElement>) {
  if (target instanceof Element && target.closest("a, button")) return;
  currentTarget.querySelector("a")?.click();
}

/** Of a column that is not sorted, and of a `detail`. */
function Header({ header, hint }: { header: string; hint?: ReactNode }) {
  if (hint === undefined) return header;
  return (
    <span className="inline-flex items-center gap-0.5">
      {header}
      {hint}
    </span>
  );
}

interface SortButtonProps<Row> {
  column: Column<Row>;
  direction: Sort["direction"] | undefined;
  onClick: () => void;
}

function SortButton<Row>({ column, direction, onClick }: SortButtonProps<Row>) {
  const Icon = direction === undefined ? ArrowDownUp : direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "group inline-flex h-10 items-center gap-1 rounded-control hover:text-ink",
        // The arrow stands on the inner side: the text keeps the edge its column has.
        column.text ? "flex-row" : "flex-row-reverse",
        direction !== undefined && "text-ink",
      )}
    >
      {column.header}
      <Icon
        aria-hidden
        className={cx(
          "size-3.5 shrink-0",
          direction === undefined &&
            "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
        )}
      />
    </button>
  );
}

interface SortPickerProps<Row> {
  columns: readonly Column<Row>[];
  sort: Sort;
  onSort: (sort: Sort) => void;
}

/** A narrow table has no header for the columns that moved into the details. */
function SortPicker<Row>({ columns, sort, onSort }: SortPickerProps<Row>) {
  const options = columns.flatMap((column) =>
    column.sort ? [{ value: column.key, label: column.header }] : [],
  );
  const asc = sort.direction === "asc";
  return (
    <div className="mb-1 flex gap-1 @4xl:hidden">
      <Select
        label="Sort by"
        options={options}
        value={sort.key}
        onChange={(key) => {
          const column = columns.find((other) => other.key === key);
          if (column) onSort(firstSort(column));
        }}
        className="grow"
      />
      <IconButton
        icon={asc ? ArrowUp : ArrowDown}
        label={asc ? "Ascending order" : "Descending order"}
        onClick={() => onSort({ ...sort, direction: asc ? "desc" : "asc" })}
      />
    </div>
  );
}
