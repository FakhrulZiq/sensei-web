"use client";

import { useId, useMemo, useState, type CSSProperties, type MouseEvent } from "react";
import { EntityLogo } from "../../entity-logo";
import { UiIcon } from "../../ui-icon";
import { findBrandForMerchant, type CatalogManifest } from "../../../lib/catalog";
import { addDays, asSen, budgetLimits, budgetWindow, comparisonWindow, dayKey, daysBetween, emptyFilters, filteredRows, todayKey, windowLabel, type FinanceRows, type Window } from "../analytics";
import { CategoryIcon } from "../category-icon";
import { FilterDateRange, FilterPanel, FilterSearch, FilterSelect } from "../filter-controls";
import { contrastingText, dateLabel, downloadCsv, hexColour, money } from "../format";
import { entityPath, type EntityTable } from "../navigation";
import { categoryTransactions } from "../planning-records";
import type { Row } from "../types";
import { readSelection, selectionQuery } from "./report-filters";

type TransactionType = "expense" | "income";
type Activity = { total: number; count: number; largest: number; latest: string };
const noActivity: Activity = { total: 0, count: 0, largest: 0, latest: "" };
const percentage = new Intl.NumberFormat("en-MY", { style: "percent", maximumFractionDigits: 1 });
const signedPercentage = new Intl.NumberFormat("en-MY", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" });

function activityByEntity(transactions: Row[], period: Window, field: "category_id" | "merchant_id") {
  const index = new Map<unknown, Record<TransactionType, Activity>>();
  for (const row of filteredRows(transactions, period)) {
    if (row[field] == null || (row.type !== "expense" && row.type !== "income")) continue;
    const totals = index.get(row[field]) ?? { expense: { ...noActivity }, income: { ...noActivity } };
    const activity = totals[row.type];
    const value = asSen(row.amount_sen);
    const date = dayKey(row);
    activity.total += value;
    activity.count++;
    activity.largest = activity.count === 1 ? value : Math.max(activity.largest, value);
    if (date > activity.latest) activity.latest = date;
    index.set(row[field], totals);
  }
  return index;
}

export function EntityRecordsScreen({ table, rows, allRows, catalog, range, query, setQuery, onAdd, onEdit, onDelete, onOpenTransactions, onOpenEntity }: {
  table: EntityTable;
  rows: Row[];
  allRows: FinanceRows;
  catalog: CatalogManifest;
  range: Window;
  query: string;
  setQuery: (value: string) => void;
  onAdd: () => void;
  onEdit: (row: Row) => void;
  onDelete: (row: Row) => void;
  onOpenTransactions: (query: string) => void;
  onOpenEntity: (id: string, query: string) => void;
}) {
  const [customRange, setCustomRange] = useState(() => {
    const selected = readSelection(range).range;
    return selected === range ? undefined : selected;
  });
  const [sort, setSort] = useState("activity");
  const [kind, setKind] = useState("");
  const [expanded, setExpanded] = useState<string>();
  const metricId = useId();
  const period = customRange ?? range;
  const categories = table === "categories";
  const singular = categories ? "category" : "merchant";
  const title = categories ? "Categories" : "Merchants";
  const dimension = categories ? "category" : "merchant";
  const today = todayKey();
  const { activity, previous, compared } = useMemo(() => {
    const field = categories ? "category_id" : "merchant_id";
    const transactions = allRows.transactions ?? [];
    const length = daysBetween(period.start, period.end);
    const compared = comparisonWindow(period, { start: addDays(period.start, -length), end: period.start }, today);
    return { activity: activityByEntity(transactions, period, field), previous: activityByEntity(transactions, compared, field), compared };
  }, [allRows.transactions, categories, period, today]);
  const budgets = useMemo(() => {
    if (!categories) return new Map();
    const allocations = categoryTransactions(allRows.transactions ?? [], allRows.settings);
    const priorCycle = { start: addDays(range.start, -daysBetween(range.start, range.end)), end: range.start };
    return new Map(budgetLimits(rows.filter((row) => row.kind !== "inflow"), allocations, range, priorCycle, today)
      .map((budget) => [budget.category.id, budget]));
  }, [allRows.settings, allRows.transactions, categories, range, rows, today]);
  const items = useMemo(() => {
    const categoryById = new Map((allRows.categories ?? []).map((row) => [row.id, row]));
    const search = query.trim().toLocaleLowerCase();
    return rows.flatMap((row) => {
      const type: TransactionType = categories && row.kind === "inflow" ? "income" : "expense";
      if (kind && type !== kind) return [];
      const name = String((categories ? row.name : row.display_name) || (categories ? "Unnamed category" : "Unnamed merchant"));
      const brand = categories ? null : findBrandForMerchant(catalog, row.brand_id, row.display_name);
      const category = categories ? undefined : categoryById.get(row.default_category_id);
      const categoryName = typeof category?.name === "string" ? category.name : "";
      if (search && ![name, brand?.name, categoryName].some((text) => text?.toLocaleLowerCase().includes(search))) return [];
      return [{
        row, name, brand, categoryName, type,
        colour: hexColour(brand?.colour) ?? hexColour(row.colour) ?? hexColour(category?.colour),
        activity: activity.get(row.id)?.[type] ?? noActivity,
        prior: previous.get(row.id)?.[type] ?? noActivity,
      }];
    }).sort((a, b) => {
      if (sort === "activity" && a.activity.total !== b.activity.total) return b.activity.total - a.activity.total;
      if (sort === "count" && a.activity.count !== b.activity.count) return b.activity.count - a.activity.count;
      if (sort === "recent" && a.activity.latest !== b.activity.latest) return b.activity.latest.localeCompare(a.activity.latest);
      return a.name.localeCompare(b.name);
    });
  }, [activity, allRows.categories, catalog, categories, kind, previous, query, rows, sort]);
  const summary = {
    spent: 0, priorSpent: 0, received: 0, expenses: 0,
  };
  for (const item of items) {
    if (item.type === "income") summary.received += item.activity.total;
    else {
      summary.spent += item.activity.total;
      summary.priorSpent += item.prior.total;
      summary.expenses += item.activity.count;
    }
  }
  const periodChanged = period.start !== range.start || period.end !== range.end;
  const hasComparison = compared.start < compared.end;
  const showSpendingComparison = hasComparison && (summary.priorSpent > 0 || summary.spent > 0);
  const showIncomeChart = categories && (kind === "income" || (!kind && summary.spent <= 0 && summary.received > 0));
  const activeItems = items.filter((item) => item.type === (showIncomeChart ? "income" : "expense") && item.activity.count > 0);
  const largest = activeItems.reduce<(typeof activeItems)[number] | undefined>((top, item) => {
    if (!top || item.activity.largest > top.activity.largest) return item;
    if (item.activity.largest === top.activity.largest && item.name.localeCompare(top.name) < 0) return item;
    return top;
  }, undefined);
  const repeatMerchants = categories ? 0 : activeItems.filter((item) => item.activity.count > 1).length;
  const listedBudgets = categories ? items.flatMap(({ row }) => {
    const budget = budgets.get(row.id);
    return budget ? [budget] : [];
  }) : [];
  const overBudget = listedBudgets.filter(({ actual, planned }) => actual > planned).length;
  const chartItems = activeItems.filter((item) => item.activity.total > 0)
    .sort((a, b) => b.activity.total - a.activity.total || a.name.localeCompare(b.name));
  const chartTotal = chartItems.reduce((total, item) => total + item.activity.total, 0);
  const chartId = `${metricId}-chart`;
  const filterCount = Number(periodChanged) + Number(Boolean(query.trim())) + Number(Boolean(kind)) + Number(sort !== "activity");
  const calendar = budgetWindow(range.start.slice(0, 7));
  const entityLink = (row: Row, type: TransactionType) => {
    const id = String(row.id);
    const query = selectionQuery({ range: period, filters: { ...emptyFilters, type } });
    return {
      href: entityPath(table, id, query),
      onClick: (event: MouseEvent<HTMLAnchorElement>) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onOpenEntity(id, query);
      },
    };
  };
  const exportRows = () => downloadCsv(`sensei-${table}-${period.start}.csv`, items.map((item) => ({
    [categories ? "Category" : "Merchant"]: item.name,
    ...(categories ? {
      Type: item.type === "income" ? "Income" : "Spending",
      "Limit (RM)": asSen(item.row.limit_sen) > 0 ? asSen(item.row.limit_sen) / 100 : "",
      "Limit period": asSen(item.row.limit_sen) > 0 ? item.row.limit_period === "week" ? "Weekly" : "Monthly" : "",
    } : { "Default category": item.categoryName }),
    "Spent (RM)": item.type === "expense" ? item.activity.total / 100 : "",
    ...(categories ? { "Income (RM)": item.type === "income" ? item.activity.total / 100 : "" } : {}),
    Transactions: item.activity.count,
    From: period.start,
    Through: addDays(period.end, -1),
    "Average transaction (RM)": item.activity.count ? Math.round(item.activity.total / item.activity.count) / 100 : "",
    "Largest transaction (RM)": item.activity.count ? item.activity.largest / 100 : "",
    "Last activity": item.activity.latest,
    "Previous period total (RM)": hasComparison ? item.prior.total / 100 : "",
    "Previous period from": hasComparison ? compared.start : "",
    "Previous period through": hasComparison ? addDays(compared.end, -1) : "",
  })));

  return <>
    <div className="page-head">
      <div><h1>{title}</h1><p className="subtitle">{categories ? "Track spending and income by category." : "See where you spend and how often."}</p></div>
      <div className="page-actions">
        <button type="button" className="button" disabled={!items.length} onClick={exportRows}>Export CSV</button>
        <button type="button" className="button primary" onClick={onAdd}><UiIcon name="plus" size={17} /> Add {singular}</button>
      </div>
    </div>
    <div className="filter-bar">
      <FilterPanel count={filterCount}>
        <FilterSearch label={`Search ${title.toLowerCase()}`} value={query} onChange={setQuery} />
        <FilterDateRange from={period.start} to={addDays(period.end, -1)}
          presets={[
            { label: "Budget cycle", from: range.start, to: addDays(range.end, -1) },
            { label: "Calendar month", from: calendar.start, to: addDays(calendar.end, -1) },
          ]} onChange={(start, through) => setCustomRange({ start, end: addDays(through, 1) })} />
        <div className="filter-grid">
          <FilterSelect label="Sort" value={sort} onChange={setSort} options={[
            { value: "activity", label: categories ? "Highest activity" : "Highest spending" },
            { value: "count", label: "Most transactions" }, { value: "recent", label: "Most recent activity" },
            { value: "name", label: "Name (A–Z)" },
          ]} />
          {categories && <FilterSelect label="Category type" value={kind} onChange={setKind} options={[
            { value: "", label: "All" }, { value: "expense", label: "Spending" }, { value: "income", label: "Income" },
          ]} />}
        </div>
        {filterCount > 0 && <button className="text-button" type="button" onClick={() => {
          setQuery(""); setCustomRange(undefined); setSort("activity"); setKind("");
        }}>Reset filters</button>}
      </FilterPanel>
      <span className="filter-count entity-period-label" role="status"><UiIcon name="weekly" size={17} />{windowLabel(period)}</span>
    </div>
    <div className="entity-overview">
      <div className="entity-overview-summary">
        <section className="card entity-period-summary" aria-label={`Summary for listed ${title.toLowerCase()}`}>
          <dl>
            <div className="entity-summary-spending">
              <dt>Spent</dt><dd className="sensitive-value">{money(summary.spent)}</dd>
              {showSpendingComparison && <dd className="entity-summary-comparison">
                {summary.priorSpent > 0
                  ? <><span className="sensitive-value">{signedPercentage.format((summary.spent - summary.priorSpent) / summary.priorSpent)}</span> vs previous period</>
                  : "No spending in the previous period"}
                <span className="entity-summary-comparison-dates">{windowLabel(compared)}</span>
              </dd>}
            </div>
            {categories
              ? <div><dt>Income</dt><dd className="sensitive-value">{money(summary.received)}</dd></div>
              : <>
                <div><dt>Purchases</dt><dd>{summary.expenses}</dd></div>
                <div><dt>Average purchase</dt><dd className="sensitive-value">{summary.expenses ? money(Math.round(summary.spent / summary.expenses)) : "—"}</dd></div>
              </>}
          </dl>
        </section>
        <section className="card entity-extra-summary" aria-labelledby={`${metricId}-patterns`}>
          <h2 id={`${metricId}-patterns`}>{categories ? showIncomeChart ? "Income activity" : "Spending and limits" : "Purchase patterns"}</h2>
          <dl>
            <div>
              <dt>{categories ? "Active categories" : "Active merchants"}</dt>
              <dd>{activeItems.length}</dd>
            </div>
            {categories ? !showIncomeChart && <div>
              <dt>Over budget</dt>
              <dd>{listedBudgets.length ? overBudget : "—"}</dd>
              <dd className="entity-extra-note">{listedBudgets.length ? `of ${listedBudgets.length} current ${listedBudgets.length === 1 ? "limit" : "limits"}` : "No limits set"}</dd>
            </div> : <div>
              <dt>Repeat merchants</dt>
              <dd>{repeatMerchants}</dd>
              <dd className="entity-extra-note">2+ purchases</dd>
            </div>}
            <div>
              <dt>{showIncomeChart ? "Largest receipt" : categories ? "Largest expense" : "Largest purchase"}</dt>
              <dd>{largest ? <span className="sensitive-value">{money(largest.activity.largest)}</span> : "—"}</dd>
              {largest && <dd className="entity-extra-note entity-extra-largest-name">{largest.name}</dd>}
            </div>
          </dl>
        </section>
      </div>
      <section className="card entity-share-chart" aria-labelledby={chartId}>
        <h2 id={chartId}>{showIncomeChart ? "Top income categories" : categories ? "Top spending categories" : "Top merchants by spending"}</h2>
        <p className="entity-chart-private">Chart hidden in Privacy Mode.</p>
        <div className="entity-chart-data">
          {chartItems.length ? <>
            <p>Share of listed {showIncomeChart ? "income" : "spending"}</p>
            <ol>
              {chartItems.slice(0, 5).map(({ row, name, activity, type }) => {
                const key = String(row.__recordId ?? row.id);
                const share = activity.total / chartTotal;
                return <li key={key}>
                  <a className="entity-chart-row" {...entityLink(row, type)}>
                    <span className="entity-chart-name">{name}</span>
                    <span className="entity-chart-value">{money(activity.total)} <span>{percentage.format(share)}</span></span>
                    <span className="entity-chart-track" aria-hidden="true"><span style={{ width: `${share * 100}%` }} /></span>
                    <span className="sr-title">Open details</span>
                  </a>
                </li>;
              })}
            </ol>
          </> : <p>No {showIncomeChart ? "income" : "spending"} for the current filters.</p>}
        </div>
      </section>
    </div>
    <div className="entity-list-heading">
      <h2>{categories ? "Category activity" : "Merchant activity"}</h2>
      <span>{items.length} {items.length === 1 ? singular : title.toLowerCase()}</span>
    </div>
    {items.length ? <ul className="entity-records" aria-label={title}>
      {items.map(({ row, name, brand, categoryName, type, colour, activity, prior }) => {
        const limit = asSen(row.limit_sen);
        const key = String(row.__recordId ?? row.id);
        const open = expanded === key;
        const detailsId = `${metricId}-${key}`;
        const budget = budgets.get(row.id);
        const shareTotal = type === "income" ? summary.received : summary.spent;
        return <li key={key} className="entity-record"
          style={colour ? { "--entity-colour": colour, "--entity-foreground": contrastingText(colour) } as CSSProperties : undefined}>
          <a className="entity-record-identity entity-record-link" {...entityLink(row, type)}>
            {categories ? <CategoryIcon row={row} /> : <div className="entity-brand-tile"><EntityLogo entry={brand} name={name} /></div>}
            <div>
              <strong>{name}</strong>
              {(categories || categoryName) && <small>{categories ? type === "income" ? "Income category" : "Spending category" : categoryName}</small>}
              {categories && limit > 0 && <small>{row.limit_period === "week" ? "Weekly limit" : "Monthly limit"} · <span className="sensitive-value">{money(limit)}</span></small>}
            </div>
          </a>
          <div className="entity-record-metric">
            <span>{type === "income" ? "Received" : "Spent"}</span>
            <strong className="sensitive-value">{money(activity.total)}</strong>
            <small>{activity.count} {activity.count === 1 ? "transaction" : "transactions"}</small>
          </div>
          <div className="entity-record-actions">
            <button type="button" className="button entity-metrics-toggle" aria-label={`Metrics for ${name}`}
              aria-expanded={open} aria-controls={detailsId}
              onClick={() => setExpanded(open ? undefined : key)}>Metrics <UiIcon name="chevron-down" size={16} /></button>
            <button type="button" className="icon-button" aria-label={`View transactions for ${name}`} title="View transactions" onClick={() => onOpenTransactions(selectionQuery({
              range: period,
              filters: { ...emptyFilters, [dimension]: String(row.id), type },
            }))}><UiIcon name="transactions" size={17} /></button>
            <button type="button" className="icon-button" aria-label={`Edit ${name}`} title="Edit" onClick={() => onEdit(row)}><UiIcon name="edit" size={17} /></button>
            <button type="button" className="icon-button" aria-label={`Delete ${name}`} title="Delete" onClick={() => onDelete(row)}><UiIcon name="trash" size={17} /></button>
          </div>
          <section className="entity-record-details" id={detailsId} aria-label={`Metrics for ${name}`} hidden={!open}>
            {open && <>
              <dl className="entity-detail-metrics">
                <div><dt>{type === "income" ? "Average receipt" : categories ? "Average expense" : "Average purchase"}</dt>
                  <dd className={activity.count ? "sensitive-value" : undefined}>{activity.count ? money(Math.round(activity.total / activity.count)) : "—"}</dd></div>
                <div><dt>{type === "income" ? "Largest receipt" : categories ? "Largest expense" : "Largest purchase"}</dt>
                  <dd className={activity.count ? "sensitive-value" : undefined}>{activity.count ? money(activity.largest) : "—"}</dd></div>
                <div><dt>{type === "income" ? "Last receipt" : categories ? "Last expense" : "Last purchase"}</dt>
                  <dd>{activity.latest ? dateLabel(`${activity.latest}T12:00:00`) : "—"}</dd></div>
                <div><dt>{type === "income" ? "Share of listed income" : "Share of listed spending"}</dt>
                  <dd className={shareTotal > 0 ? "sensitive-value" : undefined}>{shareTotal > 0 ? percentage.format(activity.total / shareTotal) : "—"}</dd></div>
                {hasComparison && <div><dt>Previous period</dt><dd className="sensitive-value">{money(prior.total)}</dd></div>}
                {hasComparison && <div><dt>Change vs previous period</dt>
                  <dd className={prior.total > 0 ? "sensitive-value" : undefined}>{prior.total > 0
                    ? signedPercentage.format((activity.total - prior.total) / prior.total)
                    : prior.count ? "Prior total was zero" : "No prior activity"}</dd></div>}
              </dl>
              {budget && <div className="entity-budget-metric">
                <div className="entity-budget-heading">
                  <div><strong>{budget.weekly ? "Weekly budget" : "Cycle budget"}</strong><small>{windowLabel(budget.range)}</small></div>
                  <strong className="sensitive-value">{budget.actual > budget.planned
                    ? `${money(budget.actual - budget.planned)} over limit`
                    : `${money(budget.planned - budget.actual)} left`}</strong>
                </div>
                <progress className="entity-budget-progress" value={Math.max(0, Math.min(budget.actual, budget.planned))} max={budget.planned} aria-label={`Budget used for ${name}`} />
                <small className="sensitive-value">{money(budget.actual)} of {money(budget.planned)} used</small>
              </div>}
            </>}
          </section>
        </li>;
      })}
    </ul> : <p className="card empty">{query.trim() || kind ? `No matching ${title.toLowerCase()}.` : `No ${title.toLowerCase()} yet.`}</p>}
  </>;
}
