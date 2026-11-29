"use client";

import { useMemo, useState } from "react";
import { type CatalogManifest, findBrandForMerchant } from "../../../lib/catalog";
import { EntityLogo } from "../../entity-logo";
import {
  accountBalance, accountMovement, accountOpeningDate, addDays, asSen, comparisonWindow, dayKey, daysBetween, filteredRows, groupRows,
  openingBalance, receiptIndex, setting, spendingStats, todayKey, totals, windowLabel, type FinanceRows, type Window,
} from "../analytics";
import { categoryTransactions, ofKind, planningRows } from "../planning-records";
import { FilterSearch, FilterSelect } from "../filter-controls";
import { dateLabel, downloadCsv, money } from "../format";
import type { Row, Screen } from "../types";
import { ScreenLink } from "../workspace-shell";
import { SortableTable } from "../sortable-table";
import { SpendingOverview } from "./spending-overview";
import { CategoryShare } from "./insight-charts";
import { ReportCalendar } from "./report-calendar";
import { ReportFilterPanel, selectionQuery, useReportSelection, type ReportSelection } from "./report-filters";

const views = ["Cash flow", "Categories", "Merchants", "Accounts", "Pots", "Receipts", "Data quality"] as const;
type View = typeof views[number];
type SavedView = { name: string; selection: ReportSelection };
const viewsKey = "webReportViewsV1";
const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function ReportsScreen({ rows, range, catalog, onNavigate, onInspect, onReceipt, onSave, busy, syncAt, privacyMode }: {
  rows: FinanceRows;
  range: Window;
  catalog: CatalogManifest;
  onNavigate: (screen: Screen, query?: string) => void;
  onInspect: (title: string, rows: Row[]) => void;
  onReceipt: (row: Row) => void;
  onSave: (row: Row) => Promise<boolean>;
  busy: boolean;
  syncAt?: string;
  privacyMode: boolean;
}) {
  const [view, setView] = useState<View>("Cash flow");
  const [selection, setSelection] = useReportSelection(range);
  const [rank, setRank] = useState("total");
  const [mode, setMode] = useState("expense");
  const [grouping, setGrouping] = useState("individual");
  const [receiptQuery, setReceiptQuery] = useState("");
  const [savedName, setSavedName] = useState("");
  const [savedView, setSavedView] = useState("");
  const savedValue = setting<SavedView[]>(rows.settings, viewsKey, []);
  const saved = Array.isArray(savedValue) ? savedValue : [];
  const today = todayKey();
  const { range: active, filters } = selection;
  const activeRows = useMemo(() => filteredRows(rows.transactions ?? [], active, filters), [rows.transactions, active, filters]);
  const length = daysBetween(active.start, active.end);
  const previousWindow = comparisonWindow(active, { start: addDays(active.start, -length), end: active.start }, today);
  const priorRows = filteredRows(rows.transactions ?? [], previousWindow, filters);
  const summary = totals(activeRows);
  const prior = totals(priorRows);
  const spending = activeRows.filter((row) => row.type === "expense");
  const splitLedger = useMemo(() => categoryTransactions(rows.transactions ?? [], rows.settings), [rows.transactions, rows.settings]);
  const reportCategory = view === "Categories" && Boolean(filters.category);
  const categoryScope = filteredRows(splitLedger, active, filters);
  const categoryPrior = filteredRows(splitLedger, previousWindow, filters);
  const receipts = receiptIndex(rows);
  const pending = (rows.commitment_payments ?? []).filter((row) => row.status === "paid" && !(rows.transactions ?? []).some((item) => item.id === row.transaction_id));
  const accountSet = new Set((rows.accounts ?? []).map((row) => row.id));
  const duplicateGroups = groupRows(activeRows, (row) => `${String(row.occurred_at ?? "").slice(0, 16)}|${row.type}|${row.account_id}|${row.to_account_id}|${row.amount_sen}|${row.merchant_id}`);
  const quality = [
    { title: "Uncategorised expenses", rows: spending.filter((row) => !row.category_id || !(rows.categories ?? []).some((item) => item.id === row.category_id)) },
    { title: "Expenses without a merchant", rows: spending.filter((row) => !row.merchant_id) },
    { title: "Possible duplicate transactions", rows: [...duplicateGroups.values()].filter((items) => items.length > 1).flat() },
    { title: "Transfers with incomplete accounts", rows: activeRows.filter((row) => (row.type === "transfer" || row.type === "repayment") && (!accountSet.has(row.account_id) || !accountSet.has(row.to_account_id) || row.account_id === row.to_account_id)) },
    { title: "Expenses without a receipt", rows: spending.filter((row) => !receipts(row)) },
  ];
  const saveView = async () => {
    const name = savedName.trim();
    if (!name) return;
    if (await onSave({ key: viewsKey, value: JSON.stringify([...saved.filter((item) => item.name !== name), { name, selection }]) })) {
      setSavedView(name);
      setSavedName("");
      return true;
    }
    return false;
  };

  return <>
    <div className="page-head">
      <div><h1>Insights</h1><p className="subtitle">{windowLabel(active)}</p></div>
      <div className="page-actions">
        <button className="button" onClick={() => onNavigate("map", selectionQuery(selection))}>Spending map</button>
        <button className="button primary" disabled={!(reportCategory ? categoryScope : activeRows).length} onClick={() => downloadCsv("sensei-filtered-transactions.csv", reportCategory ? categoryScope : activeRows)}>Export filtered rows</button>
      </div>
    </div>
    <ReportFilterPanel rows={rows} selection={selection} fallback={range} onChange={(next) => { setSavedView(""); setSelection(next); }}>
      <FilterSelect label="Saved views" value={savedView} options={[
        { value: "", label: "No saved view" }, ...saved.map((item) => ({ value: item.name, label: item.name })),
      ]} onChange={(name) => {
        setSavedView(name);
        const item = saved.find((entry) => entry.name === name);
        if (item) setSelection(item.selection);
      }} />
      <form className="filter-saved-form" onSubmit={(event) => { event.preventDefault(); if (savedName.trim()) void saveView(); }}>
        <label className="field">New view name<input value={savedName} onChange={(event) => setSavedName(event.target.value)} maxLength={50} required /></label>
        <button className="button" type="submit" disabled={!savedName.trim() || busy}>Save view</button>
      </form>
      {savedView && <button className="button" disabled={busy} onClick={async () => {
        if (await onSave({ key: viewsKey, value: JSON.stringify(saved.filter((item) => item.name !== savedView)) })) setSavedView("");
      }}>Remove view</button>}
      <button className="text-button" onClick={() => onNavigate("transactions", selectionQuery(selection))}>Open transactions</button>
      {(view === "Categories" || view === "Merchants") && <div className="filter-grid">
        {view === "Categories" && <FilterSelect label="Flow" value={mode} onChange={setMode} options={[{ value: "expense", label: "Spending" }, { value: "income", label: "Income" }]} />}
        <FilterSelect label="Group by" value={grouping} onChange={setGrouping} options={[
          { value: "individual", label: view === "Merchants" ? "Merchant" : "Category" },
          { value: "grouped", label: view === "Merchants" ? "Brand" : "Category group" },
        ]} />
        <FilterSelect label="Rank by" value={rank} onChange={setRank} options={[
          { value: "total", label: "Amount" }, { value: "count", label: "Activity" }, { value: "variance", label: "Largest change" },
        ]} />
      </div>}
      {view === "Receipts" && <FilterSearch label="Search receipt text" value={receiptQuery} onChange={setReceiptQuery} />}
    </ReportFilterPanel>
    <div className="report-tabs" role="group" aria-label="Insight views">{views.map((name) => <button key={name} className="button" aria-pressed={name === view} onClick={() => setView(name)}>{name}</button>)}</div>
    {view === "Cash flow" && <>
      <div className="report-metrics">
        <ReportStat title="Income" value={summary.income} detail={`${money(summary.income - prior.income)} change`} onClick={() => onInspect("Income", activeRows.filter((row) => row.type === "income"))} />
        <ReportStat title="Expenses" value={summary.expense} detail={`${money(summary.expense - prior.expense)} change`} onClick={() => onInspect("Expenses", spending)} />
        <ReportStat title="Net cash flow" value={summary.net} detail={summary.income > 0 ? `${Math.round(summary.net / summary.income * 100)}% of recorded income` : "Income less expenses"} />
        <ReportStat title="Transfers and repayments" value={summary.transfers} detail="Recorded account movements" onClick={() => onInspect("Transfers and repayments", activeRows.filter((row) => row.type === "transfer" || row.type === "repayment"))} />
      </div>
      <p className="subtitle report-compare">{previousWindow.end > previousWindow.start ? `Compared with ${windowLabel(previousWindow)}` : "Comparison starts when the selected period begins."}</p>
      <div className="report-columns">
        <section className="card">
          <h2 className="card-title">Spending Overview</h2>
          <SpendingOverview key={active.start + active.end} range={active} rows={activeRows} categories={rows.categories ?? []} hidden={privacyMode}
            onInspect={(window, group) => onInspect(windowLabel(window), group)} />
          {!privacyMode && <FlowTotals range={active} rows={activeRows} />}
        </section>
        <ReportCalendar title="Monthly Spending Heatmap" range={active} heatmap hidden={privacyMode}
          activity={new Map([...groupRows(spending, dayKey)].map(([date, rows]) => [date, { count: rows.length, amount: totals(rows).expense }]))}
          onSelect={(date) => onInspect(`Spending on ${dateLabel(date + "T12:00:00")}`, spending.filter((row) => dayKey(row) === date))}
      />
      </div>
      <div className="report-columns">
        <section className="card">
          <h2 className="card-title">Spending by weekday</h2>
          <SummaryList groups={weekdays.map((label, index) => ({
            label, rows: spending.filter((row) => new Date(`${dayKey(row)}T12:00:00Z`).getUTCDay() === index),
          }))} onInspect={onInspect} />
        </section>
        <section className="card">
          <h2 className="card-title">Income sources</h2>
          <SummaryList groups={[...groupRows(activeRows.filter((row) => row.type === "income"), (row) => String(row.category_id ?? "none"))]
            .map(([id, items]) => ({ label: String((rows.categories ?? []).find((row) => row.id === id)?.name ?? "Other income"), rows: items }))} onInspect={onInspect} />
          {asSen(setting(rows.settings, "salaryAmountSen", 0)) > 0 && <p className="subtitle">Expected monthly salary <strong className="sensitive-value">{money(asSen(setting(rows.settings, "salaryAmountSen", 0)))}</strong>. Recorded inflows can include other income.</p>}
        </section>
      </div>
    </>}
    {(view === "Categories" || view === "Merchants") && <Breakdown
      rows={view === "Merchants" ? spending : categoryScope.filter((row) => row.type === "expense" || row.type === "income")}
      prior={view === "Merchants" ? priorRows.filter((row) => row.type === "expense") : categoryPrior.filter((row) => row.type === "expense" || row.type === "income")}
      dimension={view === "Merchants" ? "merchant" : "category"} finance={rows} catalog={catalog} onInspect={onInspect}
      rank={rank} grouping={grouping} mode={view === "Merchants" ? "expense" : mode} privacyMode={privacyMode}
    />}
    {view === "Accounts" && <AccountsReport rows={rows} active={active} selected={filters.account} onInspect={onInspect} />}
    {view === "Pots" && <PotsReport rows={rows} range={active} />}
    {view === "Receipts" && <section className="card report-table-card">
      <div className="report-section-head"><div><h2 className="card-title">Receipt coverage</h2><p className="subtitle">{spending.filter(receipts).length} of {spending.length} expenses have a receipt record</p></div>
        <button className="button" onClick={() => onInspect("Expenses without receipts", spending.filter((row) => !receipts(row)))}>Review missing receipts</button>
      </div>
      <ReceiptRows query={receiptQuery} spending={spending} rows={rows} onReceipt={onReceipt} onInspect={onInspect} />
    </section>}
    {view === "Data quality" && <section className="card">
      <h2 className="card-title">Records to review</h2>
      <div className="report-quality">{quality.map((item) => <div className="setting-row" key={item.title}><div><strong>{item.title}</strong><span>{item.rows.length} {item.rows.length === 1 ? "record" : "records"}</span></div><button className="button" disabled={!item.rows.length} onClick={() => onInspect(item.title, item.rows)}>Review</button></div>)}</div>
      <p className="subtitle">{pending.length} paid commitment {pending.length === 1 ? "record has" : "records have"} no linked expense. <ScreenLink className="text-button" screen="commitment_payments" onNavigate={onNavigate}>Review scheduled payments</ScreenLink></p>
      <p className="subtitle">{syncAt ? `Last successful pull: ${new Date(syncAt).toLocaleString("en-MY")}` : "The browser has no recorded successful sync yet."}</p>
      <p className="subtitle">Synced ledger: {rows.transactions?.length ?? 0} transactions{rows.transactions?.length ? ` · ${dateLabel([...rows.transactions].sort((a,b) => dayKey(a).localeCompare(dayKey(b)))[0].occurred_at)} onward` : ""}.</p>
    </section>}
  </>;
}

export function ReportStat({ title, value, detail, onClick }: { title: string; value: number; detail?: string; onClick?: () => void }) {
  return <section className="card report-stat"><h2>{title}</h2>
    {onClick ? <button className="text-button sensitive-value" onClick={onClick} aria-label={`View ${title.toLowerCase()} transactions`}>{money(value)}</button> : <strong className="sensitive-value">{money(value)}</strong>}
    {detail && <small className="sensitive-value">{detail}</small>}
  </section>;
}

function FlowTotals({ range, rows }: { range: Window; rows: Row[] }) {
  const monthly = daysBetween(range.start, range.end) > 63;
  const grouped = [...groupRows(rows, (row) => dayKey(row).slice(0, monthly ? 7 : 10))].sort(([a], [b]) => a.localeCompare(b));
  const rolling = monthly ? 3 : 7;
  const series = grouped.map(([key, group]) => ({ key, ...totals(group) }));
  const points = [];
  let cumulative = 0;
  for (const [index, point] of series.entries()) {
    cumulative += point.net;
    const recent = series.slice(Math.max(0, index - rolling + 1), index + 1);
    points.push({ ...point, cumulative, average: Math.round(recent.reduce((sum, item) => sum + item.expense, 0) / recent.length) });
  }
  return points.length ? <details className="editor-advanced">
    <summary>Show cumulative and rolling totals</summary>
    <SortableTable className="report-table" label="Cumulative and rolling totals" rows={points} columns={[
      ["Period", (point) => point.key], ["Income", (point) => point.income], ["Expenses", (point) => point.expense],
      ["Cumulative net", (point) => point.cumulative], [`Average expenses across ${rolling} recorded periods`, (point) => point.average],
    ]} renderRow={(point) => <tr key={point.key}><th scope="row">{point.key}</th>
      {[point.income, point.expense, point.cumulative, point.average].map((value, column) => <td key={column} className="sensitive-value">{money(value)}</td>)}
    </tr>} />
  </details> : null;
}

function SummaryList({ groups, onInspect }: { groups: { label: string; rows: Row[] }[]; onInspect: (title: string, rows: Row[]) => void }) {
  const ranked = groups.map((item) => ({ ...item, total: spendingStats(item.rows).total })).filter((item) => item.total).sort((a, b) => b.total - a.total);
  return ranked.length ? <ul className="summary-list">{ranked.map(({ label, rows, total }) => <li key={label}><button className="report-link-row" onClick={() => onInspect(label, rows)}><span>{label}</span><strong className="sensitive-value">{money(total)}</strong></button></li>)}</ul> : <p className="empty">No activity in this period.</p>;
}

function Breakdown({ rows, prior, dimension, finance, catalog, onInspect, rank, mode, grouping, privacyMode }: {
  rows: Row[]; prior: Row[]; dimension: "category" | "merchant"; finance: FinanceRows; catalog: CatalogManifest; onInspect: (title: string, rows: Row[]) => void;
  rank: string; mode: string; grouping: string; privacyMode: boolean;
}) {
  const reference = dimension === "merchant" ? finance.merchants : finance.categories;
  const items = new Map((reference ?? []).map((row) => [String(row.id), row]));
  const key = (row: Row) => {
    const id = String(row[`${dimension}_id`] ?? "none");
    const item = items.get(id);
    if (grouping !== "grouped") return id;
    return String((dimension === "merchant" ? item?.brand_id : item?.group_name) || id);
  };
  const title = dimension === "merchant" ? "Merchant spending" : mode === "expense" ? "Spending by Category" : "Category breakdown";
  const previous = groupRows(prior.filter((row) => row.type === mode), key);
  const current = groupRows(rows.filter((row) => row.type === mode), key);
  const results = [...new Set([...current.keys(), ...previous.keys()])].map((id) => {
    const transactions = current.get(id) ?? [];
    const item = items.get(id);
    const brand = dimension === "merchant" ? findBrandForMerchant(catalog, grouping === "grouped" ? id : item?.brand_id, item?.display_name) : null;
    const name = String(item?.display_name ?? item?.name ?? brand?.name ?? (id === "none" ? dimension === "merchant" ? "No merchant" : "Uncategorised" : id));
    const stats = spendingStats(transactions);
    const previousTotal = spendingStats(previous.get(id) ?? []).total;
    return { id, transactions, name, brand, stats, variance: stats.total - previousTotal };
  }).sort((a, b) => rank === "count" ? b.stats.count - a.stats.count : rank === "variance" ? Math.abs(b.variance) - Math.abs(a.variance) : b.stats.total - a.stats.total);
  return <section className="card report-table-card">
    <div className="report-section-head"><div><h2 className="card-title">{title}</h2><p className="subtitle">Select an amount to review the source transactions.</p></div>
      <div className="report-actions">
        <button className="button" disabled={!results.length} onClick={() => downloadCsv(`sensei-${dimension}-report.csv`, results.map(({ name, stats, variance }) => ({ name, ...stats, variance_sen: variance })))}>Export breakdown</button>
      </div>
    </div>
    {dimension === "category" && mode === "expense" && <CategoryShare hidden={privacyMode}
      categories={results.map(({ id, name, stats }) => ({ id, name, total: stats.total }))}
      onInspect={(ids, name) => onInspect(name, ids.flatMap((id) => current.get(id) ?? []))} />}
    {results.length ? <SortableTable key={`${dimension}:${rank}`} className="report-table" label={title} rows={results} columns={[
      ["Name", (row) => row.name], ["Amount", (row) => row.stats.total], ["Transactions", (row) => row.stats.count],
      ["Average", (row) => row.stats.average], ["Median", (row) => row.stats.median], ["Largest", (row) => row.stats.largest],
      ["Active days", (row) => row.stats.activeDays], ["Change", (row) => row.variance],
    ]} renderRow={({ id, name, brand, stats, variance, transactions }) => <tr key={id}>
        <th scope="row">{dimension === "merchant" ? <span className="entity-cell"><EntityLogo entry={brand} name={name} />{name}</span> : name}</th>
        <td><button className="text-button sensitive-value" onClick={() => onInspect(name, transactions)}>{money(stats.total)}</button></td>
        <td>{stats.count}</td>
        {[stats.average, stats.median, stats.largest].map((value, index) => <td className="sensitive-value" key={index}>{money(value)}</td>)}
        <td>{stats.activeDays}</td><td className="sensitive-value">{money(variance)}</td>
    </tr>} /> : <p className="empty">No matching {mode === "income" ? "income" : "spending"} records.</p>}
    {dimension === "merchant" && <div className="report-table-footer">
      <h2 className="card-title">Merchant aliases and recurring activity</h2>
      <p className="subtitle">{finance.merchant_printed_names?.length ?? 0} printed names are linked to merchants. Repeated visits are calculated from recorded transactions.</p>
      {results.filter((row) => row.stats.activeDays >= 3).slice(0, 6).map((row) => <button key={row.id} className="report-link-row" onClick={() => onInspect(row.name, row.transactions)}><span>{row.name}</span><strong>{row.stats.activeDays} separate days</strong></button>)}
    </div>}
  </section>;
}

function AccountsReport({ rows, active, selected, onInspect }: { rows: FinanceRows; active: Window; selected: string; onInspect: (title: string, rows: Row[]) => void }) {
  const accounts = (rows.accounts ?? []).filter((account) => !selected || account.id === selected);
  const transactions = rows.transactions ?? [];
  const [ledger, setLedger] = useState("");
  const account = accounts.find((item) => item.id === ledger);
  let running = account ? accountBalance(account, transactions, active.start) : 0;
  const opened = account ? accountOpeningDate(account, transactions) : "";
  const activities = account ? filteredRows(transactions, active, { account: ledger, type: "", category: "", merchant: "" })
    .sort((a, b) => String(a.occurred_at).localeCompare(String(b.occurred_at)) || String(a.id).localeCompare(String(b.id)))
    .map((row) => ({ row, change: accountMovement(row, account.id), opening: false })) : [];
  if (account && opened && opened >= active.start && opened < active.end && openingBalance(account) !== 0) {
    activities.unshift({ row: { id: `opening:${ledger}`, occurred_at: opened, note: "Recorded opening balance" }, change: openingBalance(account), opening: true });
  }
  const ledgerRows: (typeof activities[number] & { balance: number })[] = [];
  for (const activity of activities) {
    running += activity.change;
    ledgerRows.push({ ...activity, balance: running });
  }
  const accountRows = accounts.map((item) => {
    const opening = accountBalance(item, transactions, active.start);
    const closing = accountBalance(item, transactions, active.end);
    const windowRows = filteredRows(transactions, active, { account: String(item.id), type: "", category: "", merchant: "" });
    const movement = windowRows.filter((row) => row.type === "transfer" || row.type === "repayment");
    const sum = (items: Row[]) => items.reduce((total, row) => total + asSen(row.amount_sen), 0);
    const numbers = [
      opening, closing, totals(windowRows).income, totals(windowRows).expense,
      sum(movement.filter((row) => row.to_account_id === item.id)), sum(movement.filter((row) => row.account_id === item.id)),
      item.type === "credit" ? sum(movement.filter((row) => row.to_account_id === item.id)) : sum(movement.filter((row) => row.account_id === item.id && (rows.accounts ?? []).some((other) => other.id === row.to_account_id && other.type === "credit"))),
    ];
    return { item, numbers };
  });
  return <section className="card report-table-card">
    <div className="report-section-head"><div><h2 className="card-title">Accounts and card balances</h2><p className="subtitle">Historical balances are reconstructed from the ledger. Negative card balances represent money owed.</p></div></div>
    <SortableTable className="report-table" label="Accounts and card balances" rows={accountRows} columns={[
      ["Account", ({ item }) => String(item.name)],
      ...["Opening", "Closing", "Income", "Expenses", "Moved in", "Moved out", "Card repayments"].map((label, index) =>
        [label, ({ numbers }: typeof accountRows[number]) => numbers[index]] as const),
      ["Ledger"],
    ]} renderRow={({ item, numbers }) => <tr key={String(item.id)}>
      <th scope="row">{String(item.name)}<small>{Number(item.excluded_from_total) ? "Excluded from Home total" : String(item.type)}</small></th>
      {numbers.map((value, index) => <td className="sensitive-value" key={index}>{money(value)}</td>)}
      <td><button className="button" onClick={() => setLedger(String(item.id))}>View ledger</button></td>
    </tr>} />
    {!accounts.length && <p className="empty">No accounts match the filters.</p>}
    {account && <div className="report-table-footer">
      <div className="report-section-head"><h2 className="card-title">{String(account.name)} ledger</h2><button className="button" disabled={!ledgerRows.length} onClick={() => downloadCsv("sensei-account-ledger.csv", ledgerRows.map(({ row, change, balance, opening }) => ({ ...row, entry_kind: opening ? "opening_balance" : "transaction", movement_sen: change, balance_sen: balance })))}>Export ledger</button></div>
      {ledgerRows.length ? <SortableTable key={ledger} className="report-table" label={`${String(account.name)} ledger`} rows={ledgerRows} columns={[
        ["Date", ({ row }) => String(row.occurred_at ?? "")], ["Transaction", ({ row }) => String(row.note || row.type)],
        ["Movement", ({ change }) => change], ["Running balance", ({ balance }) => balance],
      ]} renderRow={({ row, change, balance, opening }) => <tr key={String(row.id)}>
        <td>{dateLabel(row.occurred_at)}</td><td>{opening ? "Recorded opening balance" : <button className="text-button" onClick={() => onInspect(String(row.note ?? row.type), [row])}>{String(row.note || row.type)}</button>}</td>
        <td className="sensitive-value">{money(change)}</td><td className="sensitive-value">{money(balance)}</td>
      </tr>} /> : <p className="empty">No activity for this account in the selected range.</p>}
    </div>}
  </section>;
}

function PotsReport({ rows, range }: { rows: FinanceRows; range: Window }) {
  const pots = rows.pots ?? [];
  const [selected, setSelected] = useState("");
  const pot = pots.find((item) => item.id === selected);
  const movements = planningRows(rows.settings).filter(ofKind("pot")).filter((row) => row.pot === selected && row.date >= range.start && row.date < range.end);
  const updates = (rows.pot_updates ?? []).filter((item) => item.pot_id === selected && String(item.recorded_at).slice(0, 10) >= range.start && String(item.recorded_at).slice(0, 10) < range.end)
    .sort((a, b) => String(b.recorded_at).localeCompare(String(a.recorded_at)));
  return <section className="card report-table-card">
    <div className="report-section-head"><div><h2 className="card-title">Savings pots</h2><p className="subtitle">Virtual pots are shown separately from account balances.</p></div></div>
    {pots.length ? <SortableTable className="report-table" label="Savings pots" rows={pots} columns={[
      ["Pot", (item) => String(item.name)], ["Provider", (item) => String(item.provider_name || item.provider_type || "")],
      ["Linked account", (item) => String((rows.accounts ?? []).find((account) => account.id === item.linked_account_id)?.name ?? "")],
      ["Balance", (item) => asSen(item.current_balance_sen)], ["Target", (item) => asSen(item.target_sen) || null],
      ["Progress", (item) => asSen(item.target_sen) ? asSen(item.current_balance_sen) / asSen(item.target_sen) : null],
      ["Next update", (item) => String(item.next_update_at ?? "")], ["History"],
    ]} renderRow={(item) => {
        const saved = asSen(item.current_balance_sen);
        const target = asSen(item.target_sen);
        const due = String(item.next_update_at ?? "").slice(0, 10);
        const history = (rows.pot_updates ?? []).filter((row) => row.pot_id === item.id && /^\d{4}-\d{2}-\d{2}/.test(String(row.recorded_at)))
          .sort((a, b) => String(a.recorded_at).localeCompare(String(b.recorded_at)));
        const first = history[0];
        const last = history.at(-1);
        const duration = first && last ? daysBetween(String(first.recorded_at).slice(0, 10), String(last.recorded_at).slice(0, 10)) : 0;
        const growth = last && first ? asSen(last.balance_sen) - asSen(first.balance_sen) : 0;
        const eta = !item.archived_at && target > saved && duration > 0 && growth > 0 ? Math.ceil((target - saved) * duration / growth) : 0;
        return <tr key={String(item.id)}><th scope="row">{String(item.name)}{Boolean(item.archived_at) && <small>Archived</small>}</th>
          <td>{String(item.provider_name || item.provider_type || "—")}</td><td>{String((rows.accounts ?? []).find((a) => a.id === item.linked_account_id)?.name ?? "—")}</td>
          <td className="sensitive-value">{money(saved)}</td><td className="sensitive-value">{target ? money(target) : "—"}</td>
          <td>{target ? `${Math.round(saved / target * 100)}%` : "—"}{target > saved && <small className="sensitive-value">{money(target - saved)} left</small>}{eta > 0 && eta <= 3650 && <small>About {eta} days at the recorded pace</small>}</td>
          <td>{dateLabel(item.next_update_at)}{!item.archived_at && due && due < todayKey() && <small>Overdue</small>}</td>
          <td><button className="button" onClick={() => setSelected(String(item.id))}>View updates</button></td></tr>;
    }} /> : <p className="empty">No pots recorded.</p>}
    {pot && <div className="report-table-footer"><h2 className="card-title">{String(pot.name)} updates</h2>
      {movements.length > 0 && <p className="subtitle sensitive-value">{money(movements.filter((row) => row.movement === "contribution").reduce((sum, row) => sum + row.amount, 0))} tracked contributions · {money(movements.filter((row) => row.movement === "withdrawal").reduce((sum, row) => sum + row.amount, 0))} tracked withdrawals</p>}
      {updates.length ? <SortableTable key={selected} className="report-table" label={`${String(pot.name)} updates`} rows={updates} columns={[
        ["Date", (row) => String(row.recorded_at ?? "")], ["Balance snapshot", (row) => asSen(row.balance_sen)],
        ["Recorded return", (row) => asSen(row.return_sen)], ["Note", (row) => String(row.note ?? "")],
      ]} renderRow={(row) => <tr key={String(row.id)}><td>{dateLabel(row.recorded_at)}</td>
        <td className="sensitive-value">{money(asSen(row.balance_sen))}</td><td className="sensitive-value">{money(asSen(row.return_sen))}</td>
        <td>{String(row.note ?? "—")}</td>
      </tr>} /> : <p className="empty">No pot updates in this range.</p>}
    </div>}
  </section>;
}

function ReceiptRows({ query, spending, rows, onReceipt, onInspect }: { query: string; spending: Row[]; rows: FinanceRows; onReceipt: (row: Row) => void; onInspect: (title: string, rows: Row[]) => void }) {
  const receipts = receiptIndex(rows);
  const itemRows = groupRows(planningRows(rows.settings).filter(ofKind("receipt")), (row) => row.transaction);
  const matches = spending.flatMap((row) => {
    const receipt = receipts(row);
    const items = itemRows.get(String(row.id)) ?? [];
    const needle = query.trim().toLowerCase();
    const text = [String(receipt?.extracted_text ?? ""), ...items.map((item) => item.title)].join(" ").toLowerCase();
    return (receipt || items.length) && (!needle || text.includes(needle)) ? [{ row, receipt, items }] : [];
  });
  return <div className="report-table-footer">
    {matches.length ? <ul className="summary-list">{matches.map(({ row, receipt, items }) => <li key={String(row.id)} className="setting-row">
      <div><button className="text-button" onClick={() => onInspect("Receipt transaction", [row])}>{String((rows.merchants ?? []).find((item) => item.id === row.merchant_id)?.display_name ?? row.note ?? "Expense")}</button><span>{dateLabel(row.occurred_at)} · {receipt?.file_ref ? "Image synced" : "Text only"}</span>{Boolean(receipt?.extracted_text) && <small>{String(receipt?.extracted_text).slice(0, 220)}</small>}
       {items.length > 0 && <ul>{items.map((item) => <li key={item.key}>{item.title} · <span className="sensitive-value">{money(item.amount)}</span></li>)}</ul>}</div>
      {receipt && Boolean(receipt.file_ref) && <button className="button" onClick={() => onReceipt(receipt)}>Open receipt</button>}
    </li>)}</ul> : <p className="empty">No matching receipts.</p>}
  </div>;
}
