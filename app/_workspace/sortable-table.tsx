"use client";

import { useState, type ReactNode } from "react";

type SortValue = string | number | null | undefined;
export type TableSort = { column: string; direction: "ascending" | "descending" };
export type TableColumn<Row> = readonly [label: string, value?: (row: Row) => SortValue, id?: string];

const collator = new Intl.Collator("en-MY", { numeric: true, sensitivity: "base" });
const columnId = ([label, , id]: TableColumn<never>) => id ?? label;

export function sortTableRows<Row>(rows: readonly Row[], columns: readonly TableColumn<Row>[], sort: TableSort | null) {
  const value = columns.find((column) => columnId(column) === sort?.column)?.[1];
  if (!sort || !value) return rows;

  return rows.map((row) => ({ row, value: value(row) })).sort((a, b) => {
    const aMissing = a.value == null || a.value === "";
    const bMissing = b.value == null || b.value === "";
    if (aMissing || bMissing) return Number(aMissing) - Number(bMissing);
    const rank = typeof a.value === "number" && typeof b.value === "number"
      ? a.value - b.value : collator.compare(String(a.value), String(b.value));
    return sort.direction === "ascending" ? rank : -rank;
  }).map(({ row }) => row);
}

function SortIcon({ direction }: { direction?: TableSort["direction"] }) {
  return <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {direction !== "descending" && <path d="m3.5 4.5 2.5-2.5 2.5 2.5" />}
    {direction !== "ascending" && <path d="m3.5 7.5 2.5 2.5 2.5-2.5" />}
  </svg>;
}

export function SortableTable<Row>({
  label, rows, columns, renderRow, empty, className, wrapperClassName, mobileSort, renderMobile, sort, onSort,
}: {
  label: string;
  rows: readonly Row[];
  columns: readonly TableColumn<Row>[];
  renderRow: (row: Row) => ReactNode;
  empty?: ReactNode;
  className?: string;
  wrapperClassName?: string;
  mobileSort?: boolean;
  renderMobile?: (rows: readonly Row[]) => ReactNode;
  sort?: TableSort | null;
  onSort?: (sort: TableSort | null) => void;
}) {
  const [localSort, setLocalSort] = useState<TableSort | null>(null);
  const current = onSort ? sort : localSort;
  const active = columns.some((column) => columnId(column) === current?.column && column[1]) ? current : null;
  const sorted = sortTableRows(rows, columns, active ?? null);
  const setSort = onSort ?? setLocalSort;
  const toggle = (column: string) => setSort({
    column, direction: active?.column === column && active.direction === "ascending" ? "descending" : "ascending",
  });
  return <div className={`table-wrap${wrapperClassName ? ` ${wrapperClassName}` : ""}`}>
    {mobileSort && <div className="table-mobile-sort">
      <label>Sort by <select value={active?.column ?? ""} onChange={(event) => {
        const column = event.target.value;
        setSort(column ? { column, direction: "ascending" } : null);
      }}>
        <option value="">Default order</option>
        {columns.filter((column) => column[1]).map((column) => <option key={columnId(column)} value={columnId(column)}>{column[0]}</option>)}
      </select></label>
      {active && <button className="table-sort-button" type="button" onClick={() => toggle(active.column)}
        aria-label={`Sort ${active.direction === "ascending" ? "descending" : "ascending"}`}>
        {active.direction === "ascending" ? "Ascending" : "Descending"} <SortIcon direction={active.direction} />
      </button>}
    </div>}
    <table className={`data-table${className ? ` ${className}` : ""}`} aria-label={label} role="table">
      <thead role="rowgroup">
        <tr role="row">{columns.map((column) => {
          const [heading, value] = column;
          const id = columnId(column);
          const direction = active?.column === id ? active.direction : undefined;
          return <th key={id} scope="col" role="columnheader" aria-sort={direction}>
            {value ? <button type="button" className="table-sort-button" onClick={() => toggle(id)}>
              {heading}<SortIcon direction={direction} />
            </button> : heading}
          </th>;
        })}</tr>
      </thead>
      <tbody role="rowgroup">
        {sorted.map(renderRow)}
        {sorted.length === 0 && empty && <tr><td className="empty" colSpan={columns.length}>{empty}</td></tr>}
      </tbody>
    </table>
    {renderMobile?.(sorted)}
  </div>;
}
