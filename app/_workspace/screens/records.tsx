"use client";
import { useEffect, useMemo, useState } from "react";
import { EntityLogo } from "../../entity-logo";
import { UiIcon, type IconName } from "../../ui-icon";
import { PaymentStatus, PlanningHeading, PlanningMetric, PlanningProgress } from "../planning-ui";
import { findBankForAccount, findBrandForMerchant, findCatalogEntry, type CatalogManifest } from "../../../lib/catalog";
import { LABELS, TABLE_LABELS, keyOf, type TableName } from "../../../lib/tables";
import { amount, dateLabel, downloadCsv, money } from "../format";
import type { Row } from "../types";
import { addDays, validDay, type FinanceRows, type Window } from "../analytics";
import { FilterDateRange, FilterPanel, FilterSearch, FilterSelect, filterOptions } from "../filter-controls";
import { TransactionDetail } from "./transaction-detail";
import { EntityRecordsScreen } from "./entity-records";
import { SortableTable, sortTableRows, type TableColumn, type TableSort } from "../sortable-table";

const transactionHeadings: Record<string, string> = { transaction: "Transaction", type: "Type", amount_sen: "Amount" };
const newestFirst: TableSort = { column: "occurred_at", direction: "descending" };
const planningRegisters: Partial<Record<TableName, { title: string; subtitle: string; icon: IconName; singular: string }>> = {
  pots: { title: "Savings pots", subtitle: "Track balances and targets for virtual savings goals.", icon: "pots", singular: "pot" },
  commitment_payments: { title: "Scheduled payments", subtitle: "Review individual payment records and their status.", icon: "payments", singular: "payment" },
  pot_updates: { title: "Pot history", subtitle: "Review recorded changes to your pot balances.", icon: "history", singular: "pot update" },
};


type RecordsScreenProps = {
  searchRequest: number;
  catalog: CatalogManifest;
  table: TableName;
  uid: string;
  rows: Row[];
  allRows: FinanceRows;
  range: Window;
  query: string;
  setQuery: (value: string) => void;
  onAdd: () => void;
  onEdit: (row: Row) => void;
  onDelete: (row: Row) => void;
  onReceipt: (row: Row) => void;
  onMap?: (row: Row) => void;
  onOpenTransactions: (query: string) => void;
  onOpenEntity: (id: string, query: string) => void;
};

export function RecordsScreen(props: RecordsScreenProps) {
  if (props.table === "categories" || props.table === "merchants") {
    return <EntityRecordsScreen {...props} table={props.table} />;
  }
  return <GenericRecordsScreen {...props} />;
}

function GenericRecordsScreen({
  searchRequest,
  catalog,
  table,
  uid,
  rows,
  allRows,
  query,
  setQuery,
  onAdd,
  onEdit,
  onDelete,
  onReceipt,
  onMap,
}: RecordsScreenProps) {
  const [initial] = useState(() => typeof window === "undefined" || table !== "transactions" ? new URLSearchParams() : new URLSearchParams(window.location.search));
  const [filter, setFilter] = useState(initial.get("type") || "all");
  const [accountFilter, setAccountFilter] = useState(initial.get("account") || "all");
  const [categoryFilter, setCategoryFilter] = useState(initial.get("category") || "all");
  const [merchantFilter, setMerchantFilter] = useState(initial.get("merchant") || "all");
  const [fromDate, setFromDate] = useState(() => {
    const from = initial.get("from") ?? "";
    return validDay(from) ? from : "";
  });
  const [toDate, setToDate] = useState(() => {
    const until = initial.get("until") ?? "";
    return validDay(until) ? addDays(until, -1) : "";
  });
  const [sort, setSort] = useState<TableSort | null>(null);
  const currentSort = sort ?? (table === "transactions" ? newestFirst : null);
  const [selected, setSelected] = useState<Row | null>(null);
  const [viewName, setViewName] = useState("");
  const [selectedView, setSelectedView] = useState("");
  const [savedViews, setSavedViews] = useState<{ name: string; query: string; filter: string; account: string; category: string; merchant?: string; from: string; to: string }[]>([]);
  const viewsKey = `sensei.web.transactionViews.${uid}`;
  useEffect(() => {
    if (table !== "transactions") return;
    const frame = requestAnimationFrame(() => {
      try {
        const parsed = JSON.parse(localStorage.getItem(viewsKey) ?? "[]");
        if (Array.isArray(parsed)) setSavedViews(parsed);
      } catch { /* A corrupt local view is ignored. */ }
    });
    return () => cancelAnimationFrame(frame);
  }, [table, viewsKey]);
  const saveView = () => {
    const name = viewName.trim();
    if (!name) return;
    const view = { name, query, filter, account: accountFilter, category: categoryFilter, merchant: merchantFilter, from: fromDate, to: toDate };
    const next = [...savedViews.filter((item) => item.name !== name), view].sort((a, b) => a.name.localeCompare(b.name));
    setSavedViews(next);
    setSelectedView(name);
    setViewName("");
    localStorage.setItem(viewsKey, JSON.stringify(next));
  };
  const chooseView = (name: string) => {
    setSelectedView(name);
    const view = savedViews.find((item) => item.name === name);
    if (!view) return;
    setQuery(view.query);
    setFilter(view.filter);
    setAccountFilter(view.account);
    setCategoryFilter(view.category);
    setMerchantFilter(view.merchant ?? "all");
    setFromDate(view.from);
    setToDate(view.to);
  };
  const deleteView = () => {
    const next = savedViews.filter((item) => item.name !== selectedView);
    setSavedViews(next);
    setSelectedView("");
    localStorage.setItem(viewsKey, JSON.stringify(next));
  };
  const searchableNames = useMemo(() => {
    return new Map([
      ...(allRows.accounts ?? []).map((row) => [row.id, row.name] as const),
      ...(allRows.categories ?? []).map((row) => [row.id, row.name] as const),
      ...(allRows.merchants ?? []).map((row) => [row.id, row.display_name] as const),
      ...(allRows.commitments ?? []).map((row) => [row.id, row.name] as const),
      ...(allRows.pots ?? []).map((row) => [row.id, row.name] as const),
    ]);
  }, [allRows.accounts, allRows.categories, allRows.merchants, allRows.commitments, allRows.pots]);
  const filtered = useMemo(
    () =>
      rows.filter(
        (row) =>
          [JSON.stringify(row), ...[row.account_id, row.to_account_id, row.category_id, row.merchant_id, row.commitment_id, row.pot_id].map((id) => searchableNames.get(id))]
            .some((text) => String(text ?? "").toLowerCase().includes(query.trim().toLowerCase())) &&
          (filter === "all" ||
            String(row.type ?? row.status ?? row.kind) === filter) &&
          (table !== "transactions" ||
            ((accountFilter === "all" || String(row.account_id) === accountFilter || String(row.to_account_id) === accountFilter) &&
              (categoryFilter === "all" || String(row.category_id ?? "none") === categoryFilter) &&
              (merchantFilter === "all" || String(row.merchant_id ?? "none") === merchantFilter) &&
              (!fromDate || String(row.occurred_at ?? "").slice(0, 10) >= fromDate) &&
              (!toDate || String(row.occurred_at ?? "").slice(0, 10) <= toDate))),
      ),
    [rows, query, filter, table, accountFilter, categoryFilter, merchantFilter, fromDate, toDate, searchableNames],
  );
  const filterValues = [
    ...new Set(
      rows
        .map((row) => String(row.type ?? row.status ?? row.kind ?? ""))
        .filter(Boolean),
    ),
  ];
  const accountValues = allRows.accounts ?? [];
  const categoryValues = [...new Set(rows.map((row) => String(row.category_id ?? "none")))];
  const sortChanged = sort && (table !== "transactions" || sort.column !== newestFirst.column || sort.direction !== newestFirst.direction);
  const activeFilters = [query, filter !== "all", accountFilter !== "all", categoryFilter !== "all", merchantFilter !== "all", fromDate || toDate].filter(Boolean).length;
  const planning = planningRegisters[table];
  const register = table === "commitments";
  const planningFilter = table === "commitment_payments" ? "Status" : table === "pots" || register ? "Type" : null;
  const actions = <>
    <button className="button" onClick={() => downloadCsv(`sensei-${table}-${new Date().toISOString().slice(0, 10)}.csv`, [...sortTableRows(filtered, recordColumns(table, allRows), currentSort)])} disabled={!filtered.length}>
      Export CSV
    </button>
    {table !== "receipts" && !register && <button className="button primary" onClick={onAdd}>
      <UiIcon name="plus" size={17} /> Add {planning?.singular ?? ({ transactions: "transaction", accounts: "account", categories: "category", merchants: "merchant" } as Partial<Record<TableName, string>>)[table] ?? "record"}
    </button>}
  </>;
  return (
    <>
      {planning ? <PlanningHeading title={planning.title} detail={planning.subtitle} icon={planning.icon}>{actions}</PlanningHeading>
        : register ? <div className="planning-register-head" id="commitment-register">
          <div><h2>Manage commitments</h2><p className="subtitle">Edit recurring bills, loans and subscriptions.</p></div>
          <div className="page-actions">{actions}</div>
        </div> : <div className="page-head">
          <div><div className="eyebrow">YOUR FINANCES</div><h1>{TABLE_LABELS[table]}</h1>
            <p className="subtitle">Review and manage your synced {TABLE_LABELS[table].toLowerCase()}.</p></div>
          <div className="page-actions">{actions}</div>
        </div>}
      {planning && rows.length > 0 && <PlanningRegisterSummary table={table} rows={rows} onEdit={onEdit} />}
      <div className="filter-bar">
        <FilterPanel count={activeFilters} requestOpen={searchRequest}>
          <FilterSearch label={`Search ${TABLE_LABELS[table].toLowerCase()}`} value={query} onChange={setQuery} />
          {planningFilter && <FilterSelect label={planningFilter} value={filter} onChange={setFilter}
            options={[{ value: "all", label: "All" }, ...filterOptions(filterValues)]} />}
          {table === "transactions" && <>
            <FilterDateRange label="Dates" from={fromDate} to={toDate} optional onChange={(from, to) => { setFromDate(from); setToDate(to); }} />
            <div className="filter-grid">
            <FilterSelect label="Type" value={filter} onChange={setFilter} options={[{ value: "all", label: "All" }, ...filterOptions(filterValues)]} />
            <FilterSelect label="Account" value={accountFilter} onChange={setAccountFilter} options={[
              { value: "all", label: "All" }, ...accountValues.map((row) => ({ value: String(row.id), label: String(row.name) })),
            ]} />
            <FilterSelect label="Category" value={categoryFilter} onChange={setCategoryFilter} options={[
              { value: "all", label: "All" }, ...categoryValues.map((value) => ({ value, label: value === "none" ? "Uncategorised" : String((allRows.categories ?? []).find((row) => row.id === value)?.name ?? "Unavailable category") })),
            ]} />
            <FilterSelect label="Merchant" value={merchantFilter} onChange={setMerchantFilter} options={[
              { value: "all", label: "All" }, { value: "none", label: "No merchant" },
              ...(allRows.merchants ?? []).map((row) => ({ value: String(row.id), label: String(row.display_name) })),
            ]} />
            <FilterSelect label="Saved views" value={selectedView} onChange={chooseView} options={[
              { value: "", label: "No saved view" }, ...savedViews.map((view) => ({ value: view.name, label: view.name })),
            ]} />
            </div>
          </>}
          {(activeFilters > 0 || sortChanged) && (
            <button className="text-button" onClick={() => {
              setQuery(""); setFilter("all"); setAccountFilter("all"); setCategoryFilter("all"); setMerchantFilter("all");
              setFromDate(""); setToDate(""); setSort(null); setSelectedView("");
            }}>{activeFilters > 0 ? "Reset filters" : "Reset sort"}</button>
          )}
          {table === "transactions" && <div className="filter-panel-section">
            <form className="filter-saved-form" onSubmit={(event) => { event.preventDefault(); if (viewName.trim()) saveView(); }}>
              <label className="field">View name<input value={viewName} onChange={(event) => setViewName(event.target.value)} maxLength={40} required /></label>
              <button className="button" type="submit" disabled={!viewName.trim()}>Save view</button>
            </form>
            {selectedView && <button className="text-button" onClick={deleteView}>Delete view</button>}
          </div>}
        </FilterPanel>
        <span className="filter-count" role="status">{filtered.length} {filtered.length === 1 ? "record" : "records"}</span>
      </div>
      <section className="card table-card" id={planning ? "planning-register" : undefined}>
        <DataTable
          table={table}
          rows={filtered}
          allRows={allRows}
          catalog={catalog}
          sort={currentSort}
          onSort={setSort}
          onEdit={onEdit}
          onDelete={onDelete}
          onReceipt={table === "receipts" ? onReceipt : undefined}
          onSelect={table === "transactions" ? setSelected : undefined}
        />
      </section>
      {selected && table === "transactions" && <TransactionDetail row={selected} accounts={allRows.accounts ?? []} categories={allRows.categories ?? []} merchants={allRows.merchants ?? []} catalog={catalog} onMap={onMap ? () => { setSelected(null); onMap(selected); } : undefined} onClose={() => setSelected(null)} onEdit={() => { setSelected(null); onEdit(selected); }} onDelete={() => { setSelected(null); onDelete(selected); }} />}
    </>
  );
}

function PlanningRegisterSummary({ table, rows, onEdit }: { table: TableName; rows: Row[]; onEdit: (row: Row) => void }) {
  if (table === "pots") {
    const active = rows.filter((row) => !row.archived_at);
    const balance = active.reduce((sum, row) => sum + amount(row.current_balance_sen), 0);
    return <>
      <div className="planning-metrics">
        <PlanningMetric label="Active pot balance" icon="pots" value={money(balance)} />
        <PlanningMetric label="Active pots" icon="accounts" value={active.length} sensitive={false} />
        <PlanningMetric label="Targets reached" icon="budgets" value={active.filter((row) => amount(row.target_sen) > 0 && amount(row.current_balance_sen) >= amount(row.target_sen)).length} />
      </div>
      {active.length > 0 && <section className="card planning-pots-panel">
        <div className="report-section-head"><h2 className="card-title">Savings targets</h2>
          {active.length > 4 && <a className="text-button" href="#planning-register">All pots</a>}
        </div>
        <ul className="planning-pot-list">{active.slice(0, 4).map((row) => {
          const name = String(row.name ?? "Pot");
          const saved = amount(row.current_balance_sen);
          const target = amount(row.target_sen);
          return <li key={String(row.id)}>
            <button type="button" onClick={() => onEdit(row)} aria-label={`Edit ${name}`}>
              <strong><UiIcon name="pots" size={16} />{name}<UiIcon name="chevron" size={15} /></strong>
              <span className="sensitive-value">{money(saved)}{target > 0 && ` / ${money(target)}`}</span>
              {target > 0 && <PlanningProgress label={`${name} savings progress`} amount={saved} target={target} />}
            </button>
          </li>;
        })}</ul>
      </section>}
    </>;
  }
  if (table === "commitment_payments") {
    const paid = rows.filter((row) => row.status === "paid");
    const pending = rows.filter((row) => row.status !== "paid" && row.status !== "skipped");
    const knownPending = pending.filter((row) => row.amount_sen !== undefined && row.amount_sen !== null && row.amount_sen !== "");
    return <div className="planning-metrics">
      <PlanningMetric label="Payments recorded" icon="payments" value={rows.length} sensitive={false} />
      <PlanningMetric label="Paid" icon="commitments" value={money(paid.reduce((sum, row) => sum + amount(row.amount_sen), 0))} detail={`${paid.length} payments`} />
      <PlanningMetric label="Pending with recorded amounts" icon="weekly" value={money(knownPending.reduce((sum, row) => sum + amount(row.amount_sen), 0))}
        detail={`${pending.length} pending${knownPending.length < pending.length ? ` · ${pending.length - knownPending.length} without amounts` : ""}`} />
    </div>;
  }
  const latest = rows.reduce((date, row) => {
    const recorded = String(row.recorded_at ?? "");
    return recorded > date ? recorded : date;
  }, "");
  return <div className="planning-metrics">
    <PlanningMetric label="Balance updates" icon="history" value={rows.length} sensitive={false} />
    <PlanningMetric label="Pots updated" icon="pots" value={new Set(rows.map((row) => row.pot_id).filter(Boolean)).size} sensitive={false} />
    <PlanningMetric label="Latest update" icon="weekly" value={dateLabel(latest)} sensitive={false} />
  </div>;
}

export function DataTable({
  table,
  rows,
  allRows,
  catalog,
  onEdit,
  onDelete,
  onReceipt,
  onSelect,
  sort,
  onSort,
}: {
  table: TableName;
  rows: Row[];
  allRows: FinanceRows;
  catalog: CatalogManifest;
  onEdit?: (row: Row) => void;
  onDelete?: (row: Row) => void;
  onReceipt?: (row: Row) => void;
  onSelect?: (row: Row) => void;
  sort?: TableSort | null;
  onSort?: (sort: TableSort | null) => void;
}) {
  const columns = recordColumns(table, allRows);
  const actions = onEdit || onDelete || onReceipt || onSelect;
  const headings: TableColumn<Row>[] = actions ? [...columns, [onSelect ? "Details" : "Actions"]] : columns;
  const renderRecord = (row: Row) => {
    const linkedPlan = table === "commitment_payments" ? allRows.commitments?.find((item) => item.id === row.commitment_id)
      : table === "pot_updates" ? allRows.pots?.find((item) => item.id === row.pot_id) : undefined;
    const account = (allRows.accounts ?? []).find((item) => item.id === row.account_id);
    const merchant = (allRows.merchants ?? []).find((item) => item.id === row.merchant_id);
    const leadingName = table === "transactions" ? String(merchant?.display_name ?? row.note ?? row.type ?? "Transaction") : String(row.name ?? row.display_name ?? "");
    const logo = table === "accounts" ? findBankForAccount(catalog, row.bank_id, row.name) :
      table === "merchants" || table === "commitments" ? findBrandForMerchant(catalog, row.brand_id, row.display_name, row.name) :
        table === "transactions" ? findBrandForMerchant(catalog, merchant?.brand_id, merchant?.display_name, row.note)
          ?? findBankForAccount(catalog, account?.bank_id, account?.name) : null;
    return <tr key={String(row.__recordId ?? row.id ?? keyOf(table, row))} role="row">
      {columns.map(([heading, , field], index) => field && (
        <td key={field} role="cell"><span className="record-field-label">{heading}</span><div>{index === 0 && ["accounts", "merchants", "commitments", "transactions"].includes(table) ?
          <div className="entity-cell"><EntityLogo entry={logo} name={leadingName} /><span>{leadingName}</span></div> :
          field === "balance_sen" && table === "accounts" ? formatCell(field, (allRows.accounts ?? []).find((item) => item.id === row.id)?.balance) :
            field === "account_id" ? String(account?.name ?? "—") :
            field === "category_id" ? String((allRows.categories ?? []).find((item) => item.id === row.category_id)?.name ?? "Uncategorised") :
              field === "brand_id" ? String(findCatalogEntry(catalog, "brand", row.brand_id)?.name ?? "—") :
                field === "pot_id" || field === "commitment_id" ? String(linkedPlan?.name ?? "—") :
                  table === "commitment_payments" && field === "status" && typeof row.status === "string" ? <PaymentStatus status={row.status} /> :
                    formatCell(field, row[field])}</div></td>
      ))}
      {(onEdit || onDelete || onReceipt || onSelect) && (
        <td role="cell" className="record-row-actions">
          <div className="table-actions">
            {onSelect && <button className="button" onClick={() => onSelect(row)} aria-label={`View ${leadingName}`}>View</button>}
            {table === "receipts" && onReceipt && Boolean(row.file_ref) && (
              <button className="button" onClick={() => onReceipt(row)}>
                View
              </button>
            )}
            {onEdit && !onSelect && (
              <button
                className="icon-button"
                aria-label="Edit record"
                onClick={() => onEdit(row)}
              >
                <UiIcon name="edit" size={17} />
              </button>
            )}
            {onDelete && !onSelect && (
              <button
                className="icon-button"
                aria-label="Delete record"
                onClick={() => onDelete(row)}
              >
                <UiIcon name="trash" size={17} />
              </button>
            )}
          </div>
        </td>
      )}
    </tr>;
  };
  return <SortableTable label={TABLE_LABELS[table]} rows={rows} columns={headings} wrapperClassName="responsive-records" mobileSort
    sort={sort} onSort={onSort} empty="No matching records." renderRow={renderRecord} />;
}

function recordFields(table: TableName) {
  if (table === "transactions")
    return [
      "transaction",
      "occurred_at",
      "type",
      "amount_sen",
      "account_id",
      "category_id",
    ];
  if (table === "accounts")
    return ["name", "type", "balance_sen", "opening_balance_sen", "last4", "currency"];
  if (table === "receipts")
    return [
      "transaction_id",
      "extracted_text",
      "kept_in_cloud",
      "upload_state",
      "file_ref",
    ];
  if (table === "commitments")
    return [
      "name",
      "kind",
      "amount_sen",
      "due_day",
      "start_period",
      "method",
    ];
  if (table === "commitment_payments")
    return ["commitment_id", "period", "due_date", "amount_sen", "status"];
  if (table === "pots")
    return [
      "name",
      "type",
      "provider_name",
      "current_balance_sen",
      "target_sen",
      "update_frequency",
    ];
  if (table === "pot_updates")
    return ["pot_id", "recorded_at", "balance_sen", "return_sen", "note"];
  if (table === "settings") return ["key", "value"];
  if (table === "merchant_printed_names")
    return ["merchant_id", "printed_name", "normalised"];
  return ["type", "title", "body", "created_at", "read_at"];
}

function recordColumns(table: TableName, allRows: FinanceRows): TableColumn<Row>[] {
  const names = (rows: Row[] = [], field = "name") => new Map(rows.map((row) => [row.id, String(row[field] ?? "")]));
  const accounts = names(allRows.accounts);
  const categories = names(allRows.categories);
  const merchants = names(allRows.merchants, "display_name");
  const commitments = names(allRows.commitments);
  const pots = names(allRows.pots);
  const balances = new Map((allRows.accounts ?? []).map((row) => [row.id, row.balance]));
  const value = (row: Row, field: string) => {
    if (field === "transaction") return merchants.get(row.merchant_id) ?? String(row.note ?? row.type ?? "Transaction");
    if (field === "account_id") return accounts.get(row.account_id);
    if (field === "category_id") return categories.get(row.category_id) ?? "Uncategorised";
    if (field === "pot_id") return pots.get(row.pot_id);
    if (field === "commitment_id") return commitments.get(row.commitment_id);
    const raw = field === "balance_sen" && table === "accounts" ? balances.get(row.id) : row[field];
    if (raw === undefined || raw === null || raw === "") return null;
    return field.endsWith("_sen") || field === "due_day" || field === "kept_in_cloud" ? amount(raw) : String(raw);
  };
  return recordFields(table).map((field) => [
    (table === "transactions" ? transactionHeadings[field] : undefined) ?? LABELS[field] ?? (field === "pot_id" ? "Pot" : undefined) ?? field.replaceAll("_", " ").replace(/^./, (initial) => initial.toUpperCase()),
    (row) => value(row, field), field,
  ]);
}

function formatCell(field: string, value: unknown) {
  if (value === null || value === undefined || value === "")
    return <span className="muted">—</span>;
  if (field.endsWith("_sen") || field === "amount_sen")
    return <span className="sensitive-value">{money(amount(value))}</span>;
  if (field.endsWith("_at") || field === "due_date") return dateLabel(value);
  const stringValue =
    typeof value === "object" ? JSON.stringify(value) : String(value);
  return stringValue.length > 46 ? `${stringValue.slice(0, 43)}…` : stringValue;
}
