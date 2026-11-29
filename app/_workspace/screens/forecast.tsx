"use client";

import { UiIcon } from "../../ui-icon";
import { PaymentStatus, PlanningHeading, PlanningMetric } from "../planning-ui";
import { ScreenLink } from "../workspace-shell";
import { SortableTable } from "../sortable-table";
import { useState } from "react";
import { addDays, asSen, filteredRows, groupRows, receiptIndex, todayKey, totals, validDay, windowLabel, type FinanceRows, type Window } from "../analytics";
import { commitmentsBetween, nextPayday, projection, type Scenario } from "../forecast";
import { FilterDateRange, FilterPanel, FilterSelect, filterOptions } from "../filter-controls";
import { dateLabel, downloadCsv, money } from "../format";
import type { Row, Screen } from "../types";
import { ReportCalendar } from "./report-calendar";

export function ForecastScreen({ rows, onTransaction }: { rows: FinanceRows; onTransaction: (row: Row) => void }) {
  const today = todayKey();
  const payday = nextPayday(rows, today);
  const accounts = rows.accounts ?? [];
  const [horizon, setHorizon] = useState("30");
  const [assumption, setAssumption] = useState("");
  const [scenarioName, setScenarioName] = useState("");
  const [scenarioAccount, setScenarioAccount] = useState("");
  const [scenarioDate, setScenarioDate] = useState(today);
  const [scenarioAmount, setScenarioAmount] = useState("");
  const [scenarioType, setScenarioType] = useState("expense");
  const [scheduledId, setScheduledId] = useState("");
  const [scenario, setScenario] = useState<Scenario>();
  const end = horizon === "payday" && payday ? addDays(payday, 1) : addDays(today, Number(horizon));
  const history = filteredRows(rows.transactions ?? [], { start: addDays(today, -30), end: today });
  const committed = new Set((rows.commitment_payments ?? []).filter((row) => row.status === "paid").map((row) => row.transaction_id));
  const assumed = Math.round(totals(history.filter((row) => !committed.has(row.id))).expense / 30);
  const daily = assumption === "" ? assumed : Math.max(0, Math.round(Number(assumption) * 100));
  const base = projection(rows, today, end, daily);
  const possibleChanges = base.events.filter((event) => (event.kind === "scheduled" || event.kind === "estimated") && event.amount < 0);
  const replaced = possibleChanges.find((event) => event.id === scheduledId);
  const result = scenario ? projection(rows, today, end, daily, scenario) : base;
  const liquid = [...base.accounts].reduce((sum, id) => sum + (base.starting.get(id) ?? 0), 0);
  const obligations = base.events.filter((event) => event.amount < 0 && base.accounts.has(event.account)
    && (event.kind === "scheduled" || event.kind === "estimated") && (!payday || event.date < payday))
    .reduce((sum, event) => sum - event.amount, 0);
  const closing = result.points.at(-1)?.balance ?? liquid;
  const lowest = result.points.reduce((previous, point) => point.balance < previous.balance ? point : previous, { date: today, balance: liquid });
  const scale = Math.max(1, ...result.points.map((point) => Math.abs(point.balance)), ...base.points.map((point) => Math.abs(point.balance)));
  const plotted = result.points.filter((_, index) => index % Math.max(1, Math.ceil(result.points.length / 30)) === 0 || index === result.points.length - 1);
  const labelInterval = Math.max(1, Math.ceil(plotted.length / 8));

  return <>
    <PlanningHeading title="Cash flow forecast" icon="reports" detail={windowLabel({ start: today, end })}>
      <button className="button" disabled={!result.points.length} onClick={() => downloadCsv("sensei-cash-flow-forecast.csv", [
        ...result.points.map((point, index) => ({ date: point.date, type: "forecast_balance", baseline_sen: base.points[index]?.balance, projected_sen: point.balance })),
        ...result.events.map(({ date, name, account, amount, kind, status }) => ({ date, name, account, amount_sen: amount, type: kind, status })),
      ])}>Export forecast</button>
    </PlanningHeading>
    <div className="planning-metrics">
      <PlanningMetric label="Opening cash" icon="accounts" value={money(liquid)} detail="Included debit and cash accounts" />
      <PlanningMetric label="After known commitments" icon="commitments" value={money(liquid - obligations)} detail={payday ? "Before next payday" : "Through the selected period"} />
      <PlanningMetric label="Lowest projected cash" icon="arrow-down-left" value={money(lowest.balance)} detail={dateLabel(lowest.date)} />
      <PlanningMetric label="Projected ending cash" icon="reports" value={money(closing)} detail={scenario ? <span className="sensitive-value">{money(closing - (base.points.at(-1)?.balance ?? liquid))} vs. baseline</span> : "Baseline projection"} />
      {payday && <PlanningMetric label="Through next payday" icon="weekly" value={money(projection(rows, today, addDays(payday, 1), daily, scenario).points.at(-1)?.balance ?? 0)} detail={dateLabel(payday)} />}
    </div>
    <div className="planning-forecast-layout">
      <section className="card planning-forecast-card">
        <div className="report-section-head"><div><h2 className="card-title">Projected daily cash</h2><p className="subtitle">Columns below the midpoint show a projected shortfall.</p></div></div>
        <div className="forecast-chart" role="img" aria-label="Projected combined cash balances">{plotted.map((point, index) => <div className={point.balance < 0 ? "forecast-negative" : "forecast-positive"} key={point.date} title={`${dateLabel(point.date)} · ${money(point.balance)}`}>
          <span style={{ height: `${Math.abs(point.balance) / scale * 50}%` }} />
          {(index % labelInterval === 0 || index === plotted.length - 1) && <small>{point.date.slice(5)}</small>}
        </div>)}</div>
      </section>
      <div className="planning-stack">
          <section className="card planning-form-card"><h2 className="card-title">Assumptions</h2>
            <div className="report-fields">
              <FilterSelect label="Projection through" value={horizon} onChange={setHorizon} options={[
                ...(payday ? [{ value: "payday", label: "Next payday" }] : []),
                ...["30", "60", "90"].map((value) => ({ value, label: `${value} days` })),
              ]} />
              <label className="field">Daily spending estimate (RM)<input type="number" min="0" step="0.01" placeholder={(assumed / 100).toFixed(2)} value={assumption} onChange={(event) => setAssumption(event.target.value)} /></label>
            </div>
            <p className="subtitle">The default uses expenses over the last 30 days, excluding linked commitment payments. The daily assumption applies to combined cash, while account balances show named movements.</p>
          </section>
          <section className="card planning-form-card"><h2 className="card-title">Test a scenario</h2>
            <form onSubmit={(event) => {
              event.preventDefault();
              if (scenarioType === "cancel" && replaced) {
                setScenario({ name: replaced.name, account: replaced.account, date: replaced.date, amount: 0, replaceEvent: replaced.id });
                return;
              }
              if (scenarioType === "delay" && replaced && validDay(scenarioDate) && scenarioDate >= today && scenarioDate < end) {
                setScenario({ name: `Delayed ${replaced.name}`, account: replaced.account, date: scenarioDate, amount: replaced.amount, replaceEvent: replaced.id });
                return;
              }
              if ((scenarioType === "expense" || scenarioType === "income") && validDay(scenarioDate) && scenarioDate >= today && scenarioDate < end && scenarioAccount && Number(scenarioAmount) > 0) {
                setScenario({ name: scenarioName.trim() || "Scenario adjustment", account: scenarioAccount, date: scenarioDate, amount: Math.round(Number(scenarioAmount) * 100) * (scenarioType === "income" ? 1 : -1) });
              }
            }}>
              <div className="report-fields">
                <label className="field">Name<input value={scenarioName} onChange={(event) => setScenarioName(event.target.value)} placeholder="e.g. Delay a purchase" /></label>
                <label className="field">Effect<select value={scenarioType} onChange={(event) => setScenarioType(event.target.value)}><option value="expense">Extra outflow or allocation</option><option value="income">Extra inflow or avoided expense</option><option value="cancel">Cancel a scheduled payment</option><option value="delay">Move a scheduled payment</option></select></label>
                {(scenarioType === "cancel" || scenarioType === "delay") ? <label className="field">Scheduled payment<select required value={scheduledId} onChange={(event) => setScheduledId(event.target.value)}><option value="">Choose a payment</option>{possibleChanges.map((event) => <option key={event.id} value={event.id}>{event.name} · {dateLabel(event.date)}</option>)}</select></label> : <>
                <label className="field">Account<select aria-label="Account" value={scenarioAccount} required onChange={(event) => setScenarioAccount(event.target.value)}><option value="">Choose an account</option>{accounts.map((row) => <option key={String(row.id)} value={String(row.id)}>{String(row.name)}</option>)}</select></label>
                <label className="field">Amount (RM)<input type="number" min="0.01" step="0.01" required value={scenarioAmount} onChange={(event) => setScenarioAmount(event.target.value)} /></label></>}
                {scenarioType !== "cancel" && <label className="field">Date<input type="date" min={today} max={addDays(end, -1)} required value={scenarioDate} onChange={(event) => setScenarioDate(event.target.value)} /></label>}
              </div>
              <div className="report-actions"><button className="button primary" type="submit">Apply scenario</button>{scenario && <button type="button" className="button" onClick={() => setScenario(undefined)}>Remove scenario</button>}</div>
            </form>
          </section>
      </div>
      <section className="card planning-forecast-balances">
        <div className="report-section-head"><h2 className="card-title">Balances by account</h2></div>
        <SortableTable className="report-table" label="Balances by account" rows={accounts} columns={[
          ["Account", (row) => String(row.name)], ["Opening", (row) => result.starting.get(String(row.id)) ?? 0],
          ["Lowest", (row) => result.lows.get(String(row.id)) ?? 0], ["Projected closing", (row) => result.balances.get(String(row.id)) ?? 0],
        ]} renderRow={(row) => <tr key={String(row.id)}><th scope="row">{String(row.name)}</th>
          {[result.starting, result.lows, result.balances].map((values, index) => <td className="sensitive-value" key={index}>{money(values.get(String(row.id)) ?? 0)}</td>)}
        </tr>} />
      </section>
    </div>
    <section className="card report-table-card">
      <div className="report-section-head"><h2 className="card-title">Recorded and projected events</h2></div>
      <SortableTable className="report-table" label="Recorded and projected events" rows={result.events} columns={[
        ["Date", (event) => event.date], ["Event", (event) => event.name],
        ["Account", (event) => String(accounts.find((row) => row.id === event.account)?.name ?? "")],
        ["Type", (event) => event.kind], ["Amount", (event) => event.kind === "unknown" ? null : event.amount],
      ]} renderRow={(event) => <tr key={event.id}><td>{dateLabel(event.date)}</td>
        <th scope="row">{event.transaction ? <button className="text-button" onClick={() => onTransaction(event.transaction!)}>{event.name}</button> : event.name}<small>{event.status}</small></th>
        <td>{String(accounts.find((row) => row.id === event.account)?.name ?? "—")}</td><td>{event.kind}</td>
        <td className="sensitive-value">{event.kind === "unknown" ? "Unknown" : money(event.amount)}</td>
      </tr>} />
      {!result.events.length && <p className="empty">No recorded or scheduled events in this horizon.</p>}
    </section>
  </>;
}

export function CommitmentsReport({ rows, range, onTransaction, onAdd, onNavigate }: {
  rows: FinanceRows; range: Window; onTransaction: (row: Row) => void; onAdd: () => void; onNavigate: (screen: Screen) => void;
}) {
  const [start, setStart] = useState(range.start);
  const [through, setThrough] = useState(addDays(range.end, -1));
  const [status, setStatus] = useState("");
  const [account, setAccount] = useState("");
  const [day, setDay] = useState("");
  const [kind, setKind] = useState("");
  const today = todayKey();
  const commitments = rows.commitments ?? [];
  const end = addDays(through, 1);
  const active = validDay(start) && validDay(through) && start <= through;
  const scheduled = active ? commitmentsBetween(rows, start, end, today) : [];
  const payments = rows.commitment_payments ?? [];
  const byPayment = new Map(payments.map((row) => [String(row.id), String(row.commitment_id)]));
  const forEvent = (id: string) => commitments.find((row) => String(row.id) === (byPayment.get(id) ?? id.slice(0, id.lastIndexOf(":"))));
  const matching = scheduled.filter((event) => (!status || event.status === status) && (!account || event.account === account) && (!kind || forEvent(event.id)?.kind === kind));
  const events = day ? matching.filter((event) => event.date === day) : matching;
  const paid = scheduled.filter((event) => event.status === "paid");
  const remaining = scheduled.filter((event) => event.status !== "paid" && event.status !== "skipped");
  const sum = (events: typeof scheduled) => events.reduce((total, event) => total + event.amount, 0);
  const overdue = commitmentsBetween(rows, today, addDays(today, 1), today, true).filter((event) => event.status === "overdue");
  const onTime = paid.filter((event) => event.transaction && String(event.transaction.occurred_at).slice(0, 10) <= event.date).length;
  const receipts = receiptIndex(rows);
  return <>
    <PlanningHeading title="Commitments" icon="commitments" detail={active ? windowLabel({ start, end }) : undefined}>
      <a className="button" href="#commitment-register">Manage commitments</a>
      <button type="button" className="button primary" onClick={onAdd}><UiIcon name="plus" />Add commitment</button>
    </PlanningHeading>
    <div className="filter-bar planning-actions">

      <FilterPanel count={[status, kind, account, start !== range.start || through !== addDays(range.end, -1)].filter(Boolean).length}>
        <FilterDateRange from={start} to={through} onChange={(from, to) => { setDay(""); setStart(from); setThrough(to); }} />
        <div className="filter-grid"><FilterSelect label="Status" value={status} onChange={(value) => { setDay(""); setStatus(value); }} options={[
          { value: "", label: "All" }, ...filterOptions(["upcoming", "due", "overdue", "paid", "skipped"]),
        ]} />
        <FilterSelect label="Type" value={kind} onChange={(value) => { setDay(""); setKind(value); }} options={[
          { value: "", label: "All" }, ...filterOptions(["bill", "loan", "subscription"]),
        ]} />
        <FilterSelect label="Payment account" value={account} onChange={(value) => { setDay(""); setAccount(value); }} options={[
          { value: "", label: "All" }, ...(rows.accounts ?? []).map((item) => ({ value: String(item.id), label: String(item.name) })),
        ]} />
        </div>
        {(status || kind || account || start !== range.start || through !== addDays(range.end, -1)) && <button className="text-button" onClick={() => {
          setStatus(""); setKind(""); setAccount(""); setDay(""); setStart(range.start); setThrough(addDays(range.end, -1));
        }}>Reset filters</button>}
      </FilterPanel>
      <ScreenLink className="button" screen="commitment_payments" onNavigate={onNavigate}><UiIcon name="payments" />Scheduled payments</ScreenLink>
      <p className="subtitle filter-note">{onTime} linked payments recorded on time · {remaining.filter((event) => event.kind === "unknown").length} unpaid amounts unknown.</p>
    </div>
    <div className="planning-metrics">
      <PlanningMetric label="Planned payments" icon="weekly" value={money(sum(paid) + sum(remaining))} />
      <PlanningMetric label="Paid" icon="payments" value={money(sum(paid))} detail={`${paid.length} recorded`} />
      <PlanningMetric label="Remaining" icon="commitments" value={money(sum(remaining))} detail={`${remaining.length} payments`} />
      <PlanningMetric label="Overdue across cycles" icon="history" value={money(sum(overdue))} detail={`${overdue.length} overdue`} />
    </div>
    <div className="planning-schedule">
      {active && <ReportCalendar title="Due-date calendar" range={{ start, end }} selectedDate={day} dayUnit="payment"
        activity={new Map([...groupRows(matching, (event) => event.date)].map(([date, items]) => [date, { count: items.length, amount: sum(items) }]))}
        onSelect={(date) => setDay((current) => current === date ? "" : date)}
      />}
      <section className="card report-table-card">
        <div className="report-section-head"><div><h2 className="card-title">Payments by due date</h2>{day && <p className="subtitle">Showing {dateLabel(day + "T12:00:00")} <button className="text-button" onClick={() => setDay("")}>Clear date</button></p>}</div><button className="button" disabled={!events.length} onClick={() => downloadCsv("sensei-payment-schedule.csv", events.map(({ transaction, ...event }) => ({ ...event, transaction_id: transaction?.id })))}>Export schedule</button></div>
        {events.length ? <SortableTable className="report-table" label="Payments by due date" rows={events} columns={[
          ["Due date", (event) => event.date], ["Commitment", (event) => event.name],
          ["Account", (event) => String((rows.accounts ?? []).find((row) => row.id === event.account)?.name ?? "")],
          ["Status", (event) => event.status], ["Amount", (event) => event.kind === "unknown" ? null : event.amount], ["Transaction"],
        ]} renderRow={(event) => {
            const commitment = forEvent(event.id);
            const loan = asSen(commitment?.total_payments);
            const paidCount = asSen(commitment?.paid_before) + payments.filter((row) => row.commitment_id === commitment?.id && row.status === "paid").length;
            return <tr key={event.id}>
              <td>{dateLabel(event.date)}</td><th scope="row">{event.name}<small>{String(commitment?.kind ?? "")} · {String(commitment?.method ?? "")}</small>{loan > 0 && <small>{Math.max(0, loan - paidCount)} instalments left{event.loanEnd ? ` · ends ${event.loanEnd}` : ""}</small>}</th>
              <td>{String((rows.accounts ?? []).find((row) => row.id === event.account)?.name ?? "—")}</td><td><PaymentStatus status={event.status} /></td>
              <td className="sensitive-value">{event.kind === "unknown" ? "Unknown" : money(event.amount)}{event.kind === "estimated" && <small>Estimated</small>}{event.unusual && <small>Above recent bill average</small>}</td>
              <td>{event.transaction ? <button className="button" onClick={() => onTransaction(event.transaction!)}>View{receipts(event.transaction) ? " with receipt" : " transaction"}</button> : "—"}</td>
            </tr>;
        }} /> : <p className="empty">No matching scheduled payments.</p>}
      </section>
    </div>
  </>;
}
