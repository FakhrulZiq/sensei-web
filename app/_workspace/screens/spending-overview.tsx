"use client";

import { useMemo, useState } from "react";
import { addDays, asSen, dayKey, daysBetween, inWindow, monthShift, windowLabel, type Window } from "../analytics";
import { money } from "../format";
import type { Row } from "../types";

const monthLabel = new Intl.DateTimeFormat("en-MY", { timeZone: "UTC", month: "short" });
const dayLabel = new Intl.DateTimeFormat("en-MY", { timeZone: "UTC", month: "short", day: "numeric" });
const plotHeight = 148;
const categoryKey = (row: Row) => String(row.category_id || "");

function spendingBuckets(range: Window, rows: Row[], categories: Row[], weekly?: boolean) {
  const expenses = rows.filter((row) => row.type === "expense" && inWindow(dayKey(row), range));
  const totals = new Map<string, number>();
  for (const row of expenses) {
    const id = categoryKey(row);
    totals.set(id, (totals.get(id) ?? 0) + asSen(row.amount_sen));
  }
  const names = new Map(categories.map((category) => [String(category.id), String(category.name || "Uncategorised")]));
  const ranked = [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const series = ranked.slice(0, 3).map(([id]) => ({ ids: [id], name: names.get(id) ?? "Uncategorised" }));
  if (ranked.length > 3) series.push({ ids: ranked.slice(3).map(([id]) => id), name: "Other categories" });
  const seriesById = new Map(series.flatMap((item, index) => item.ids.map((id) => [id, index] as const)));

  const days = daysBetween(range.start, range.end);
  const monthly = !weekly && days > 45;
  const step = !weekly && days <= 7 ? 1 : 7;
  const points = [];
  for (let start = range.start; start < range.end;) {
    const next = monthly ? `${monthShift(start.slice(0, 7), 1)}-01` : addDays(start, step);
    const end = next < range.end ? next : range.end;
    const window = { start, end };
    const group = expenses.filter((row) => inWindow(dayKey(row), window));
    const amounts = series.map(() => 0);
    for (const row of group) amounts[seriesById.get(categoryKey(row))!] += asSen(row.amount_sen);
    const label = (monthly ? monthLabel : dayLabel).format(new Date(start));
    points.push({ ...window, group, amounts, total: amounts.reduce((sum, value) => sum + Math.max(0, value), 0), label });
    start = end;
  }
  return { points, series };
}

export function SpendingOverview({ range, rows, categories, weekly, hidden, onInspect }: {
  range: Window;
  rows: Row[];
  categories: Row[];
  weekly?: boolean;
  hidden?: boolean;
  onInspect: (range: Window, rows: Row[]) => void;
}) {
  const [selection, setSelection] = useState("");
  const [preview, setPreview] = useState("");
  const data = useMemo(() => hidden ? null : spendingBuckets(range, rows, categories, weekly), [range, rows, categories, weekly, hidden]);
  if (!data) return <p className="chart-state">Spending is hidden in Privacy Mode.</p>;

  const { points, series } = data;
  const peak = Math.max(0, ...points.map((point) => point.total));
  if (!peak) return <p className="chart-state">No expenses in this period.</p>;
  const selected = points.find((point) => point.start === (preview || selection));
  const pinned = points.find((point) => point.start === selection);
  return <div className="spending-overview">
    <div className="spending-overview-key">{series.map((item, index) => <span key={index}>
      <i className={`spending-series-${index}`} aria-hidden="true" />{item.name}
    </span>)}</div>
    <div className="spending-overview-chart">
      <div className="spending-overview-scroll">
        <div className="spending-overview-buckets" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(44px, 1fr))` }}>
          {points.map((point) => {
            const height = point.total / peak * plotHeight;
            const segmentCount = point.amounts.filter((amount) => amount > 0).length;
            const gap = Math.min(3, height / Math.max(1, segmentCount * 2));
            const breakdown = series.flatMap((item, index) => point.amounts[index] ? [`${item.name} ${money(point.amounts[index])}`] : []);
            return <button type="button" key={point.start} className="spending-overview-bucket"
              aria-label={`${windowLabel(point)}, ${breakdown.join(", ") || "no expenses"}`}
              aria-pressed={pinned?.start === point.start}
              data-preview={selected?.start === point.start}
              onFocus={() => setPreview(point.start)} onBlur={() => setPreview("")}
              onPointerEnter={(event) => { if (event.pointerType === "mouse") setPreview(point.start); }} onPointerLeave={() => setPreview("")}
              onClick={() => setSelection(point.start)}>
              <span className="spending-overview-plot" aria-hidden="true">
                {height > 0 ? <span className="spending-overview-stack" style={{ height, gap }}>
                  {point.amounts.map((amount, index) => amount > 0 && <i key={index} className={`spending-series-${index}`} style={{ flexGrow: amount }} />)}
                </span> : <span className="spending-overview-zero" />}
              </span>
              <small>{point.label}</small>
            </button>;
          })}
        </div>
      </div>
      {selected && <div className="spending-overview-callout" aria-hidden="true">
        <strong>{windowLabel(selected)}</strong>
        {selected.total > 0 ? <dl>{series.map((item, index) => <div key={index}>
          <dt><i className={`spending-series-${index}`} />{item.name}</dt><dd>{money(selected.amounts[index])}</dd>
        </div>)}</dl> : <span>No expenses</span>}
      </div>}
    </div>
    {pinned && pinned.group.length > 0 && <button type="button" className="text-button" onClick={() => onInspect(pinned, pinned.group)}>View expenses</button>}
  </div>;
}
