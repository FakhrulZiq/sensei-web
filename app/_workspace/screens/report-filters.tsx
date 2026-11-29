"use client";

import { useState } from "react";
import { addDays, budgetWindow, monthShift, validDay, emptyFilters, type FinanceRows, type ReportFilters, type Window } from "../analytics";

import { FilterDateRange, FilterPanel, FilterSelect } from "../filter-controls";

export type ReportSelection = { range: Window; filters: ReportFilters };
const filterKeys = ["account", "category", "merchant", "type"] as const;

export function readSelection(fallback: Window): ReportSelection {
  const params = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
  const start = params.get("from") ?? "";
  const end = params.get("until") ?? "";
  return {
    range: validDay(start) && validDay(end) && start < end ? { start, end } : fallback,
    filters: Object.fromEntries(filterKeys.map((key) => [key, params.get(key) ?? ""])) as ReportFilters,
  };
}

export function selectionQuery({ range, filters }: ReportSelection) {
  const params = new URLSearchParams({ from: range.start, until: range.end });
  for (const key of filterKeys) if (filters[key]) params.set(key, filters[key]);
  return params.toString();
}

export function useReportSelection(fallback: Window) {
  const [selection, setSelection] = useState(() => readSelection(fallback));
  const change = (next: ReportSelection) => {
    setSelection(next);
    window.history.replaceState(null, "", `${window.location.pathname}?${selectionQuery(next)}${window.location.hash}`);
  };
  return [selection, change] as const;
}

export function ReportFilterPanel({ rows, selection, onChange, fallback, lockedDimension, children }: {
  rows: FinanceRows;
  selection: ReportSelection;
  onChange: (value: ReportSelection) => void;
  fallback: Window;
  lockedDimension?: "category" | "merchant";
  children?: React.ReactNode;
}) {
  const { range, filters } = selection;
  const group = (key: "account" | "category" | "merchant", title: string, options: FinanceRows[keyof FinanceRows], field: string) => (
    <FilterSelect label={title} value={filters[key]} options={[
      { value: "", label: "All" },
      ...(key !== "account" ? [{ value: "none", label: key === "category" ? "Uncategorised" : "No merchant" }] : []),
      ...(options ?? []).map((item) => ({ value: String(item.id), label: String(item[field] ?? item.id) })),
    ]} onChange={(value) => onChange({ range, filters: { ...filters, [key]: value } })} />
  );
  const presets = [
    { label: "Budget cycle", ...fallback },
    { label: "Calendar month", ...budgetWindow(fallback.start.slice(0, 7)) },
    { label: "Three months", start: monthShift(fallback.start.slice(0, 7), -2) + "-01", end: fallback.end },
    { label: "Year to date", start: fallback.start.slice(0, 4) + "-01-01", end: fallback.end },
  ].map(({ label, start, end }) => ({ label, from: start, to: addDays(end, -1) }));

  const changedPeriod = range.start !== fallback.start || range.end !== fallback.end;
  const activeCount = Object.values(filters).filter(Boolean).length + Number(changedPeriod);
  return <div className="filter-bar">
    <FilterPanel count={activeCount}>
      <FilterDateRange from={range.start} to={addDays(range.end, -1)} presets={presets}
        onChange={(from, to) => onChange({ range: { start: from, end: addDays(to, 1) }, filters })} />
      <div className="filter-grid">
      {group("account", "Account", rows.accounts, "name")}
      {lockedDimension !== "category" && group("category", "Category", rows.categories, "name")}
      {lockedDimension !== "merchant" && group("merchant", "Merchant", rows.merchants, "display_name")}
      <FilterSelect label="Type" value={filters.type} options={[
        { value: "", label: "All" }, { value: "expense", label: "Expenses" }, { value: "income", label: "Income" },
        { value: "transfer", label: "Transfers" }, { value: "repayment", label: "Repayments" },
      ]} onChange={(type) => onChange({ range, filters: { ...filters, type } })} />
      </div>
      {activeCount > 0 &&
        <button className="text-button" onClick={() => onChange({ range: fallback, filters: { ...emptyFilters } })}>Reset filters</button>}
      {children && <div className="filter-panel-section">{children}</div>}
    </FilterPanel>
  </div>;
}
