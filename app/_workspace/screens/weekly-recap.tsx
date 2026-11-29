"use client";
import type { CatalogManifest } from "../../../lib/catalog";
import type { TableName } from "../../../lib/tables";
import { amount, dateLabel, money } from "../format";
import type { Row } from "../types";
import { addDays, todayKey, windowLabel } from "../analytics";
import { PlanningHeading, PlanningMetric } from "../planning-ui";
import { SpendingOverview } from "./spending-overview";
import { DataTable } from "./records";

export function WeeklyRecapScreen({ rows, catalog, privacyMode, onInspect, onTransaction }: {
  rows: Record<TableName, Row[]>; catalog: CatalogManifest; privacyMode: boolean;
  onInspect: (title: string, transactions: Row[]) => void; onTransaction: (row: Row) => void;
}) {
  const today = new Date();
  const start = new Date(today);
  start.setDate(today.getDate() - 6);
  start.setHours(0, 0, 0, 0);
  const range = { start: todayKey(start), end: addDays(todayKey(today), 1) };
  const transactions = (rows.transactions ?? []).filter((row) => {
    const date = new Date(String(row.occurred_at ?? ""));
    return !Number.isNaN(date.getTime()) && date >= start && date <= today;
  });
  const expenses = transactions.filter((row) => row.type === "expense");
  const income = transactions.filter((row) => row.type === "income");
  const spent = expenses.reduce((sum, row) => sum + amount(row.amount_sen), 0);
  const received = income.reduce((sum, row) => sum + amount(row.amount_sen), 0);
  const categoryTotals = new Map<string, number>();
  for (const row of expenses) {
    const key = String(row.category_id ?? "none");
    categoryTotals.set(key, (categoryTotals.get(key) ?? 0) + amount(row.amount_sen));
  }
  const top = [...categoryTotals.entries()].sort((a, b) => b[1] - a[1])[0];
  const topCategory = (rows.categories ?? []).find((row) => row.id === top?.[0]);
  return <>
    <PlanningHeading title="Weekly recap" icon="weekly" detail={`${dateLabel(start.toISOString())} – ${dateLabel(today.toISOString())}`} />
    <div className="planning-metrics">
      <PlanningMetric label="Spent" icon="arrow-up-right" value={money(spent)} detail={`${expenses.length} expenses`} />
      <PlanningMetric label="Received" icon="arrow-down-left" value={money(received)} detail={`${income.length} income records`} />
      <PlanningMetric label="Net change" icon="reports" value={money(received - spent)} detail="Income less spending" />
      <PlanningMetric label="Top category" icon="categories" value={topCategory ? String(topCategory.name) : top ? "Uncategorised" : "—"} sensitive={false}
        detail={top ? <span className="sensitive-value">{money(top[1])}</span> : "No spending this week"} />
    </div>
    <section className="card report-table-card">
      <h2 className="card-title">Spending this week</h2>
      <SpendingOverview range={range} rows={transactions} categories={rows.categories ?? []} hidden={privacyMode}
        onInspect={(window, items) => onInspect(windowLabel(window), items)} />
    </section>
    <section className="card table-card">
      <header className="card-head planning-table-head"><h2 className="card-title">This week’s transactions</h2></header>
      <DataTable table="transactions" rows={[...transactions].sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at)))}
        allRows={rows} catalog={catalog} onSelect={onTransaction} />
    </section>
  </>;
}
