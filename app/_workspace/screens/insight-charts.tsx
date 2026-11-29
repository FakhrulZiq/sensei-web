"use client";

import { useId, useState } from "react";
import { money } from "../format";

type CategoryTotal = { name: string; colour: string; total: number };

export function Metric({ label, value, note, tone }: { label: string; value: string; note: string; tone?: string }) {
  return <div className="card"><div className="metric-label">{label}</div><div className={`metric-value ${tone ?? ""}`}>{value}</div><div className="metric-note">{note}</div></div>;
}

export function TrendChart({ values }: { values: { label: string; value: number }[] }) {
  const max = Math.max(0, ...values.map((item) => item.value));
  return <div className="dashboard-chart" role="img" aria-label={`Daily expenses. Highest day ${money(max)}.`}>
    {values.map((item, index) => <div key={item.label} className="dashboard-chart-day" title={`Day ${item.label}: ${money(item.value)}`}><span style={{ height: `${max > 0 ? item.value / max * 100 : 0}%` }} />{(index === 0 || index === values.length - 1 || index % 7 === 0) && <small>{item.label}</small>}</div>)}
  </div>;
}

export function Donut({ categories, total }: { categories: CategoryTotal[]; total: number }) {
  const segments = categories.map((item, index) => {
    const start = total ? categories.slice(0, index).reduce((sum, previous) => sum + previous.total, 0) / total * 100 : 0;
    const end = total ? start + item.total / total * 100 : 0;
    return `${item.colour} ${start}% ${end}%`;
  });
  return <div className="donut-row"><div className="report-donut" style={{ background: segments.length ? `conic-gradient(${segments.join(", ")})` : "var(--surface-muted)" }}><span className="sensitive-value">{money(total)}</span></div><div className="category-list">{categories.map((item) => <div className="category-row" key={item.name}><div className="category-label"><i className="dot" style={{ background: item.colour }} />{item.name}</div><div className="category-amount sensitive-value">{money(item.total)}</div><strong>{total ? Math.round(item.total / total * 100) : 0}%</strong></div>)}{!categories.length && <div className="empty">No spending in this period.</div>}</div></div>;
}

export function CategoryShare({ categories, hidden, onInspect }: {
  categories: { id: string; name: string; total: number }[];
  hidden: boolean;
  onInspect: (ids: string[], name: string) => void;
}) {
  const [selectedId, setSelectedId] = useState("");
  const pattern = useId();
  if (hidden) return <p className="chart-state">Category spending is hidden in Privacy Mode.</p>;
  const ranked = categories.filter((category) => category.total > 0).sort((a, b) => b.total - a.total);
  const total = ranked.reduce((sum, category) => sum + category.total, 0);
  if (!total) return <p className="chart-state">No spending in this period.</p>;

  const segments = ranked.slice(0, 3).map((category) => ({ ...category, ids: [category.id] }));
  if (ranked.length > 3) segments.push({
    id: "other-categories", name: "Other",
    total: ranked.slice(3).reduce((sum, category) => sum + category.total, 0),
    ids: ranked.slice(3).map((category) => category.id),
  });
  const selected = segments.find((item) => item.id === selectedId);
  const percentage = (value: number) => new Intl.NumberFormat("en-MY", {
    style: "percent", maximumFractionDigits: 1,
  }).format(value / total);
  const circumference = 2 * Math.PI * 39;

  return <div className="category-share">
    <div className="category-share-ring">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <defs><pattern id={pattern} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="3" height="3" fill="var(--category-green)" /><path d="M 0 0 V 3" stroke="var(--surface)" strokeWidth="1" />
        </pattern></defs>
        {segments.map((item, index) => {
          const length = item.total / total * circumference;
          const single = segments.length === 1;
          const gap = single ? 0 : Math.min(15, length / 2);
          const previous = segments.slice(0, index).reduce((sum, segment) => sum + segment.total, 0);
          const start = previous / total * circumference + gap / 2;
          return <circle key={item.id} cx="50" cy="50" r="39" fill="none"
            className={`category-arc category-tone-${index}`}
            style={index === 1 ? { stroke: `url(#${pattern})` } : undefined}
            opacity={selected && selected.id !== item.id ? 0.4 : 1}
            strokeWidth="12" strokeLinecap={!single && length >= 26 ? "round" : "butt"}
            strokeDasharray={single ? undefined : `${length - gap} ${circumference}`}
            strokeDashoffset={-start} transform="rotate(-90 50 50)" onClick={() => setSelectedId(item.id)} />;
        })}
      </svg>
      <div className="category-share-center"><span>{selected?.name ?? "Total spending"}</span><strong>{selected ? percentage(selected.total) : money(total)}</strong></div>
    </div>
    <div className="category-share-legend">
      {segments.map((item, index) => <button type="button" key={item.id} aria-pressed={item.id === selected?.id} onClick={() => setSelectedId(item.id)}>
        <i className={`category-tone-${index}`} aria-hidden="true" />
        <span>{item.name}<small>{money(item.total)}</small></span><strong>{percentage(item.total)}</strong>
      </button>)}
      {selected && <button type="button" className="text-button" onClick={() => onInspect(selected.ids, selected.name)}>View transactions</button>}
    </div>
  </div>;
}
