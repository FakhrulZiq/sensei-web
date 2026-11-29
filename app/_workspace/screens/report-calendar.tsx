"use client";

import { useState } from "react";
import { addDays, budgetWindow, daysBetween, inWindow, todayKey, type Window } from "../analytics";
import { FilterDate, FilterPanel, filterMonth } from "../filter-controls";
import { dateLabel, money } from "../format";

type CalendarDay = { count: number; amount: number };

export function ReportCalendar({ title, range, activity, onSelect, selectedDate, preferredMonth, heatmap = false, hidden = false, dayUnit = selectedDate === undefined ? "record" : "transaction" }: {
  title: string;
  range: Window;
  activity: Map<string, CalendarDay>;
  onSelect: (date: string) => void;
  selectedDate?: string;
  preferredMonth?: string;
  heatmap?: boolean;
  hidden?: boolean;
  dayUnit?: string;
}) {
  const firstMonth = range.start.slice(0, 7);
  const lastMonth = addDays(range.end, -1).slice(0, 7);
  const [choice, setChoice] = useState("");
  const currentMonth = todayKey().slice(0, 7);
  const defaultMonth = heatmap ? lastMonth : firstMonth;
  const month = [choice, preferredMonth, heatmap ? currentMonth : undefined]
    .find((candidate) => candidate && candidate >= firstMonth && candidate <= lastMonth) ?? defaultMonth;
  const window = budgetWindow(month);
  const leading = (new Date(`${window.start}T00:00:00Z`).getUTCDay() + 6) % 7;
  const count = daysBetween(window.start, window.end);
  const days = Array.from({ length: count }, (_, index) => addDays(window.start, index));
  const max = Math.max(1, ...days.map((date) => inWindow(date, range) ? activity.get(date)?.amount ?? 0 : 0));

  const [picked, setPicked] = useState("");
  const activeDays = days.filter((date) => inWindow(date, range) && (activity.get(date)?.amount ?? 0) > 0);
  const highest = activeDays.reduce((best, date) => (activity.get(date)?.amount ?? 0) > (activity.get(best)?.amount ?? 0) ? date : best, "");
  const total = activeDays.reduce((sum, date) => sum + (activity.get(date)?.amount ?? 0), 0);
  const selected = days.includes(picked) && inWindow(picked, range) ? activity.get(picked) : undefined;

  if (heatmap) return <section className="card report-calendar-card spending-heatmap-card">
    <div className="report-section-head">
      <h2 className="card-title">{title}</h2>
      <FilterPanel label={filterMonth(month)}><FilterDate label="Month" type="month" min={firstMonth} max={lastMonth} value={month} onChange={setChoice} /></FilterPanel>
    </div>
    {hidden ? <p className="chart-state">Spending activity is hidden in Privacy Mode.</p> : <>
      <div className="spending-heatmap">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <span className="calendar-weekday" key={day}>{day}</span>)}
        {Array.from({ length: leading }, (_, index) => <span key={index} aria-hidden="true" />)}
        {days.map((date) => {
          const day = activity.get(date);
          const label = dateLabel(date + "T12:00:00");
          const intensity = Math.max(0, Math.ceil((day?.amount ?? 0) / max * 4));
          return inWindow(date, range) && day?.count ? <button key={date} type="button" data-level={intensity}
            aria-label={`${label}, ${money(day.amount)}, ${day.count} transactions`} aria-pressed={picked === date}
            onClick={() => setPicked(date)}>{Number(date.slice(-2))}</button>
            : <span key={date} data-level={inWindow(date, range) ? 0 : "unavailable"}
                aria-label={`${label}, ${inWindow(date, range) ? "no spending" : "outside selected dates"}`}>{Number(date.slice(-2))}</span>;
        })}
      </div>
      <div className="heatmap-key">Less {Array.from({ length: 5 }, (_, index) => <i key={index} data-level={index} aria-hidden="true" />)} More</div>
      <dl className="heatmap-summary">
        <div><dt>Total spending</dt><dd>{money(total)}</dd></div>
        <div><dt>Highest-spend day</dt><dd>{highest ? dateLabel(highest + "T12:00:00") : "—"}</dd></div>
        <div><dt>Spending days</dt><dd>{activeDays.length}</dd></div>
      </dl>
      {selected && <div className="heatmap-detail">
        <span>{dateLabel(picked + "T12:00:00")} · {money(selected.amount)} · {selected.count} {selected.count === 1 ? "expense" : "expenses"}</span>
        <button className="text-button" type="button" onClick={() => onSelect(picked)}>View expenses</button>
      </div>}
    </>}
  </section>;

  return <section className="card report-calendar-card">
    <div className="report-section-head">
      <h2 className="card-title">{title}</h2>
      <FilterPanel label={selectedDate === undefined ? "Calendar month" : filterMonth(month)}><FilterDate label="Month" type="month" min={firstMonth} max={lastMonth} value={month} onChange={setChoice} /></FilterPanel>
    </div>
    <div className="report-calendar">
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <span className="calendar-weekday" key={day}>{day}</span>)}
      {Array.from({ length: leading }, (_, index) => <span key={index} aria-hidden="true" />)}
      {days.map((date) => {
        const day = activity.get(date);
        return day?.count && inWindow(date, range) ? (
          <button key={date} className="calendar-day" aria-label={`${dateLabel(date + "T12:00:00")}, ${day.count} ${dayUnit}${day.count === 1 ? "" : "s"}`}
            aria-pressed={selectedDate === undefined ? undefined : selectedDate === date} onClick={() => onSelect(date)}
            style={{ background: `color-mix(in srgb, var(--accent) ${12 + Math.round(day.amount / max * 21)}%, var(--surface))` }}>
            <strong>{Number(date.slice(-2))}</strong><small className="sensitive-value">{money(day.amount)}</small>
          </button>
        ) : <span key={date} className="calendar-day calendar-inactive">{Number(date.slice(-2))}</span>;
      })}
    </div>
  </section>;
}
