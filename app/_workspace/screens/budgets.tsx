"use client";

import { UiIcon } from "../../ui-icon";
import { PlanningHeading, PlanningMetric, PlanningProgress } from "../planning-ui";
import { SortableTable } from "../sortable-table";
import { useMemo, useState } from "react";
import type { TableName } from "../../../lib/tables";
import { addDays, asSen, budgetLimits, budgetPayday, budgetSnapshot, budgetWindow, comparisonWindow, currentCycle, daysBetween, filteredRows, monthShift, setting, snapshotKey, todayKey, totals, windowLabel, type FinanceRows, type Window } from "../analytics";
import { categoryTransactions } from "../planning-records";
import { FilterDate, FilterDateRange, FilterPanel, FilterSelect, filterMonth } from "../filter-controls";
import { defaults } from "../defaults";
import { dateLabel, downloadCsv, money } from "../format";
import type { Row } from "../types";

export function BudgetsScreen({
  month, setMonth, rows, onEdit, onAdd, onInspect, onSave, busy,
}: {
  month: string;
  setMonth: (value: string) => void;
  rows: FinanceRows;
  onEdit: (table: TableName, row: Row) => void;
  onAdd: () => void;
  onInspect: (title: string, transactions: Row[]) => void;
  onSave: (row: Row) => Promise<boolean>;
  busy: boolean;
}) {
  const today = todayKey();
  const payday = budgetPayday(rows.settings);
  const selected = month || currentCycle(today, payday);
  const [compare, setCompare] = useState("");
  const [order, setOrder] = useState("variance");
  const [newCategory, setNewCategory] = useState("");
  const [custom, setCustom] = useState<Window | null>(null);
  const [weekFocus, setWeekFocus] = useState("");
  const [rollover, setRollover] = useState(false);
  const [useCurrent, setUseCurrent] = useState(false);
  const savedSnapshot = budgetSnapshot(rows.settings, selected);
  const snapshot = useCurrent ? null : savedSnapshot;
  const history = (rows.settings ?? []).flatMap((row) => {
    const key = String(row.key ?? "");
    const month = key.slice(key.lastIndexOf(":") + 1);
    return key === snapshotKey(month) && budgetSnapshot(rows.settings, month) ? [month] : [];
  }).sort().reverse();
  const priorMonth = compare || monthShift(selected, -1);
  const previous = budgetSnapshot(rows.settings, priorMonth);
  const policy = snapshot?.payday ?? payday;
  const cycle = custom ?? snapshot?.window ?? budgetWindow(selected, policy);
  const baseline = previous?.window ?? budgetWindow(priorMonth, policy);
  const compared = comparisonWindow(cycle, baseline, today);
  const baseLimit = asSen(snapshot?.limit ?? setting(rows.settings, "monthlyBudgetSen", 0));
  const cycleRows = filteredRows(rows.transactions ?? [], cycle);
  const priorRows = filteredRows(rows.transactions ?? [], compared);
  const current = totals(cycleRows).expense;
  const prior = totals(priorRows).expense;
  const baselineActual = totals(filteredRows(rows.transactions ?? [], baseline)).expense;
  const rolloverAmount = rollover && previous && previous.window.end === cycle.start && previous.window.end <= today ? Math.max(0, asSen(previous.limit) - baselineActual) : 0;
  const plan = baseLimit + rolloverAmount;
  const shownComparison = compared.end > compared.start ? windowLabel(compared) : "the selected comparison once this cycle begins";
  const categories = rows.categories ?? [];
  const allocations = useMemo(() => categoryTransactions(rows.transactions ?? [], rows.settings), [rows.transactions, rows.settings]);
  const limits = budgetLimits(snapshot?.categories ?? categories, allocations, cycle, baseline, today, weekFocus, Boolean(compare))
    .sort((a, b) => order === "name" ? String(a.category.name).localeCompare(String(b.category.name))
      : order === "actual" ? b.actual - a.actual : (b.actual - b.planned) - (a.actual - a.planned));
  const plannedShare = (used: number, limit: number) => limit ? `${Math.round(used / limit * 100)}%` : "—";
  const dayCount = Math.max(0, daysBetween(today, cycle.end) - 1);
  const budgetRows = [
    { name: "Overall spending", start: cycle.start, end_exclusive: cycle.end, planned_sen: plan || "", actual_sen: current, remaining_sen: plan ? plan - current : "", comparison_sen: prior },
    ...limits.map((line) => ({
      name: String(line.category.name), start: line.range.start, end_exclusive: line.range.end,
      planned_sen: line.planned, actual_sen: line.actual, remaining_sen: line.planned - line.actual, comparison_sen: line.previous,
    })),
  ];
  const sourceRows = [
    ...cycleRows.filter((row) => row.type === "expense").map((row) => ({ budget: "Overall spending", ...row })),
    ...limits.flatMap((line) => line.contributing.map((row) => ({ budget: String(line.category.name), ...row }))),
  ];

  return <>
    <PlanningHeading title="Budget review" icon="budgets" detail={windowLabel(cycle)}>
      <button className="button primary" type="button" onClick={onAdd}><UiIcon name={baseLimit ? "edit" : "plus"} />{baseLimit ? "Edit monthly budget" : "Set monthly budget"}</button>
    </PlanningHeading>
    <div className="filter-bar">
      <FilterPanel count={[custom, weekFocus, compare, rollover, useCurrent, order !== "variance"].filter(Boolean).length}>
        <div className="filter-grid"><FilterDate label="Cycle" type="month" value={selected} onChange={(value) => { setCustom(null); setUseCurrent(false); setMonth(value); }} />
        <FilterDate label="Compare with" type="month" value={priorMonth} onChange={setCompare} /></div>
        <FilterDateRange label="Dates" from={cycle.start} to={addDays(cycle.end, -1)} onChange={(from, to) => setCustom({ start: from, end: addDays(to, 1) })} />
        <div className="filter-grid">
        {history.length > 0 && <FilterSelect label="Saved cycles" value={savedSnapshot ? selected : ""} options={[
          { value: "", label: "Choose a saved cycle" }, ...history.map((item) => ({ value: item, label: filterMonth(item) })),
        ]} onChange={(value) => { if (value) { setCustom(null); setUseCurrent(false); setMonth(value); } }} />}
        {limits.some((line) => line.weekly) && <FilterDate label="Weekly limits" min={cycle.start} max={addDays(cycle.end, -1)} optional
          value={weekFocus >= cycle.start && weekFocus < cycle.end ? weekFocus : ""} onChange={setWeekFocus} />}
        {previous && previous.window.end === cycle.start && previous.window.end <= today && (
          <FilterSelect label="Rollover" value={rollover ? "on" : "off"} onChange={(value) => setRollover(value === "on")}
            options={[{ value: "off", label: "Off" }, { value: "on", label: "Include unused budget" }]} />
        )}
        {savedSnapshot && <FilterSelect label="Budget source" value={useCurrent ? "current" : "snapshot"} onChange={(value) => { setCustom(null); setUseCurrent(value === "current"); }}
          options={[{ value: "snapshot", label: "Saved snapshot" }, { value: "current", label: "Current limits" }]} />}
        <FilterSelect label="Sort by" value={order} onChange={setOrder} options={[
            { value: "variance", label: "Budget variance" }, { value: "actual", label: "Actual amount" }, { value: "name", label: "Category" },
          ]} /></div>
        {custom && <button className="text-button" onClick={() => setCustom(null)}>Restore cycle dates</button>}
      </FilterPanel>
      <div className="filter-bar-actions">
        <button className="button" disabled={busy || Boolean(savedSnapshot)} onClick={() => void onSave({ key: snapshotKey(selected), value: JSON.stringify({
          month: selected, capturedAt: new Date().toISOString(), window: cycle, payday: policy, limit: baseLimit,
          categories: categories.filter((row) => asSen(row.limit_sen) > 0).map(({ id, name, kind, limit_sen, limit_period, limit_account_ids, limit_reset_weekday, hidden }) => ({ id, name, kind, limit_sen, limit_period, limit_account_ids, limit_reset_weekday, hidden })),
        }) })}>{savedSnapshot ? "Snapshot saved" : "Save budget snapshot"}</button>
        <button className="button" onClick={() => downloadCsv(`sensei-budget-${selected}.csv`, budgetRows)}>Export budget</button>
        <button className="button" disabled={!sourceRows.length} onClick={() => downloadCsv(`sensei-budget-transactions-${selected}.csv`, sourceRows)}>Export source rows</button>
      </div>
      <p className="subtitle filter-note">{snapshot ? `Using the plan saved on ${dateLabel(snapshot.capturedAt)}.` : savedSnapshot ? "Using current limits for comparison. The saved snapshot is preserved." : "Using current limits. A snapshot preserves the amounts and rules for this cycle."}</p>
    </div>
    <div className="planning-budget-summary">
      <section className="card planning-metric planning-budget-lead">
        <div className="planning-metric-head">
          <h2><span className="planning-icon"><UiIcon name="budgets" size={16} /></span>Overall spending</h2>
          <span className="planning-status">{today < cycle.start ? "Upcoming cycle" : today >= cycle.end ? "Closed cycle" : `${dayCount} full ${dayCount === 1 ? "day" : "days"} left`}</span>
        </div>
        <button className="planning-metric-value sensitive-value" aria-label="View overall spending transactions" type="button"
          onClick={() => onInspect("Overall spending", cycleRows.filter((row) => row.type === "expense"))}>{money(current)}</button>
        {plan > 0 && <PlanningProgress label="Budget used" amount={current} target={plan} over={current > plan} />}
        <div className="planning-metric-detail sensitive-value">{plan > 0 ? `${plannedShare(current, plan)} of the monthly budget used` : "No monthly budget set"}</div>
      </section>
      <PlanningMetric label="Planned" icon="weekly" value={plan ? money(plan) : "—"} detail={rolloverAmount > 0 && <span className="sensitive-value">{money(rolloverAmount)} rolled over</span>} />
      <PlanningMetric label={plan && current > plan ? "Over budget" : "Remaining"} icon="pots"
        value={plan ? money(Math.abs(plan - current)) : "—"} detail={<span className="sensitive-value">{money(current - prior)} change vs. {shownComparison}</span>} />
    </div>
    <section className="card report-table-card">
      <div className="report-section-head">
        <div><h2 className="card-title">Category limits</h2><p className="subtitle">Select an actual amount to review its transactions.</p></div>
      </div>
      {limits.length ? <SortableTable key={order} className="report-table" label="Category limits" rows={limits.map((line) => {
        const expected = line.planned * line.elapsed / daysBetween(line.range.start, line.range.end);
        const pace = line.actual > line.planned ? "Over limit" : line.elapsed === 0 ? "Upcoming" : line.actual > expected ? "Ahead of pace" : "Within pace";
        return { ...line, pace };
      })} columns={[
        ["Category", (line) => String(line.category.name)], ["Limit window", (line) => `${line.weekly ? "Weekly" : "Monthly"} ${line.range.start}`],
        ["Planned", (line) => line.planned], ["Actual", (line) => line.actual], ["Remaining", (line) => line.planned - line.actual],
        ["Pace", (line) => line.pace], ["Previous", (line) => line.previous], ["Action"],
      ]} renderRow={(line) => {
          const category = categories.find((row) => row.id === line.category.id);
          return <tr key={String(line.category.id)}>
            <th scope="row">{String(line.category.name)}</th>
            <td>{line.weekly ? "Weekly" : "Monthly"}<small>{windowLabel(line.range)}</small></td>
            <td className="sensitive-value">{money(line.planned)}</td>
            <td><button className="text-button sensitive-value" aria-label={`View ${String(line.category.name)} transactions`} onClick={() => onInspect(String(line.category.name), line.contributing)}>{money(line.actual)}</button></td>
            <td className="sensitive-value">{money(line.planned - line.actual)}</td>
            <td><span className="planning-status" data-tone={line.pace === "Over limit" ? "danger" : line.pace === "Ahead of pace" ? "warning" : line.pace === "Within pace" ? "positive" : undefined}>{line.pace}</span><small className="sensitive-value">{plannedShare(line.actual, line.planned)} used</small></td>
            <td className="sensitive-value">{money(line.previous)}</td>
            <td>{category && <button className="button" onClick={() => onEdit("categories", category)}>Edit limit</button>}</td>
          </tr>;
      }} /> : <p className="empty">Set a limit on a spending category to start tracking it here.</p>}
      <div className="report-actions report-table-footer">
        <label className="field">Category<select value={newCategory} onChange={(event) => setNewCategory(event.target.value)}><option value="">Choose a category</option>{categories.filter((row) => !Number(row.hidden)).map((row) => <option key={String(row.id)} value={String(row.id)}>{String(row.name)}</option>)}</select></label>
        <button className="button" disabled={!newCategory} onClick={() => { const category = categories.find((row) => row.id === newCategory); if (category) onEdit("categories", category); }}>Set category limit</button>
        <button className="button" onClick={() => onEdit("categories", defaults("categories"))}>Create category</button>
      </div>
    </section>
  </>;
}
