import { accountBalance, addDays, asSen, budgetWindow, currentCycle, dayKey, groupRows, monthShift, paydaySetting, setting, todayKey, type FinanceRows } from "./analytics";
import type { Row } from "./types";

export type ForecastEvent = { id: string; date: string; account: string; name: string; amount: number; kind: "scheduled" | "estimated" | "hypothetical" | "recorded" | "unknown"; status: string; transaction?: Row; unusual?: boolean; loanEnd?: string };
export type Scenario = { name: string; amount: number; date: string; account: string; replaceEvent?: string };
const dueDate = (period: string, day: number) => budgetWindow(monthShift(period, 1), day).start;

function billEstimate(commitment: Row, payments: Row[], before: string) {
  const history = payments.filter((row) => row.status === "paid" && row.amount_sen != null && String(row.paid_at ?? row.due_date).slice(0, 10) < before)
    .sort((a, b) => String(b.period).localeCompare(String(a.period))).slice(0, 3);
  return history.length ? Math.round(history.reduce((sum, row) => sum + asSen(row.amount_sen), 0) / history.length) : asSen(commitment.amount_sen);
}

export function commitmentsBetween(rows: FinanceRows, start: string, end: string, today: string, includeOverdue = false): ForecastEvent[] {
  const byCommitment = groupRows(rows.commitment_payments ?? [], (row) => String(row.commitment_id));
  const transactions = new Map((rows.transactions ?? []).map((row) => [row.id, row]));
  const events: ForecastEvent[] = [];
  for (const commitment of rows.commitments ?? []) {
    const day = Math.min(31, Math.max(1, asSen(commitment.due_day)));
    const first = String(commitment.start_period ?? "");
    if (!/^\d{4}-\d{2}$/.test(first)) continue;
    const payments = byCommitment.get(String(commitment.id)) ?? [];
    const periodRows = new Map<string, Row>();
    for (const row of [...payments].sort((a, b) => Number(a.status !== "upcoming") - Number(b.status !== "upcoming") || String(b.id).localeCompare(String(a.id)))) periodRows.set(String(row.period), row);
    const ended = String(commitment.ended_at ?? "").slice(0, 10);
    const instalments = asSen(commitment.total_payments);
    const last = instalments ? monthShift(first, Math.max(0, instalments - asSen(commitment.paid_before))) : "";
    if (!ended) {
      for (let period = start.slice(0, 7); period <= end.slice(0, 7); period = monthShift(period, 1)) {
        if (period >= first && (!last || period < last) && !periodRows.has(period)) {
          periodRows.set(period, { period, due_date: dueDate(period, day), status: "upcoming" });
        }
      }
    }
    for (const [period, payment] of periodRows) {
      const date = String(payment.due_date ?? "").slice(0, 10);
      const overdue = payment.status === "upcoming" && date < today;
      if (!date || date >= end || (date < start && !(includeOverdue && overdue && !ended))) continue;
      if (ended && date >= ended && payment.status === "upcoming") continue;
      const transaction = transactions.get(payment.transaction_id);
      const actual = payment.status === "paid";
      const explicit = payment.amount_sen != null;
      const variable = commitment.kind === "bill";
      const estimate = variable ? billEstimate(commitment, payments, date) : asSen(commitment.amount_sen);
      const amount = asSen(payment.amount_sen ?? estimate);
      const status = overdue ? "overdue" : payment.status === "upcoming" && date <= addDays(today, Math.max(0, asSen(commitment.remind_days_before))) ? "due" : String(payment.status);
      events.push({
        id: String(payment.id ?? `${commitment.id}:${period}`), date, account: String(transaction?.account_id ?? commitment.account_id ?? ""),
        name: String(commitment.name ?? "Commitment"), amount,
        kind: !amount && payment.status !== "skipped" ? "unknown" : actual ? "recorded" : !explicit && variable ? "estimated" : "scheduled", status, transaction,
        unusual: actual && variable && estimate > 0 && amount * 4 >= estimate * 5,
        loanEnd: last ? monthShift(last, -1) : undefined,
      });
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

export function nextPayday(rows: FinanceRows, today = todayKey()) {
  const payday = paydaySetting(rows.settings);
  return payday ? budgetWindow(currentCycle(today, payday), payday).end : null;
}

export function projection(rows: FinanceRows, start: string, end: string, dailySpend: number, scenario?: Scenario) {
  const transactions = rows.transactions ?? [];
  const starting = new Map((rows.accounts ?? []).map((account) => [String(account.id), accountBalance(account, transactions, start)]));
  const accounts = new Set((rows.accounts ?? []).filter((row) => row.type !== "credit" && !Number(row.excluded_from_total)).map((row) => String(row.id)));
  const bills = commitmentsBetween(rows, start, end, start, true)
    .filter((event) => event.status !== "paid" && event.status !== "skipped")
    .map((event) => ({ ...event, date: event.date < start ? start : event.date, amount: -event.amount }));
  const recorded = transactions.filter((row) => dayKey(row) >= start && dayKey(row) < end).flatMap<ForecastEvent>((row) => {
    const base = { id: String(row.id), date: dayKey(row), name: String(row.note || row.type), kind: "recorded" as const, status: "Recorded", transaction: row };
    const source = { ...base, account: String(row.account_id), amount: asSen(row.amount_sen) * (row.type === "income" ? 1 : -1) };
    return row.type === "transfer" || row.type === "repayment"
      ? [source, { ...source, id: `${source.id}:destination`, account: String(row.to_account_id), amount: -source.amount }]
      : [source];
  });
  const estimated: ForecastEvent[] = [];
  const salary = asSen(setting(rows.settings, "salaryAmountSen", 0));
  const salaryAccount = String(setting(rows.settings, "salaryAccountId", ""));
  const payday = paydaySetting(rows.settings);
  if (salary > 0 && payday && starting.has(salaryAccount)) {
    for (let month = start.slice(0, 7); month <= end.slice(0, 7); month = monthShift(month, 1)) {
      const date = dueDate(month, payday);
      if (date >= start && date < end && !recorded.some((row) => row.date === date && row.account === salaryAccount && row.amount === salary && row.transaction?.type === "income")) {
        estimated.push({ id: `salary:${month}`, date, name: "Expected salary", amount: salary, account: salaryAccount, kind: "estimated", status: "Expected" });
      }
    }
  }
  const removed = scenario?.replaceEvent ? bills.find((event) => event.id === scenario.replaceEvent) : undefined;
  const all = [...bills.filter((event) => event !== removed), ...recorded, ...estimated];
  if (removed && scenario) all.push({ ...removed, id: "scenario-removal", amount: 0, kind: "hypothetical", status: "Removed from scenario" });
  if (scenario?.amount && scenario.date >= start && scenario.date < end) all.push({ id: "scenario", date: scenario.date, name: scenario.name, amount: scenario.amount, account: scenario.account, kind: "hypothetical", status: "Scenario" });
  const byDay = new Map<string, ForecastEvent[]>();
  for (const event of all) byDay.set(event.date, [...(byDay.get(event.date) ?? []), event]);
  const balances = new Map(starting);
  const lows = new Map(starting);
  const linked = new Set((rows.commitment_payments ?? []).filter((row) => row.status === "paid").map((row) => row.transaction_id));
  let discretionary = 0;
  const points = [];
  for (let date = start; date < end; date = addDays(date, 1)) {
    for (const event of byDay.get(date) ?? []) {
      const balance = (balances.get(event.account) ?? 0) + event.amount;
      balances.set(event.account, balance);
      lows.set(event.account, Math.min(lows.get(event.account) ?? balance, balance));
    }
    const actual = (byDay.get(date) ?? []).reduce((sum, event) => event.transaction?.type === "expense" && accounts.has(event.account) && !linked.has(event.transaction.id) ? sum - event.amount : sum, 0);
    discretionary += Math.max(0, dailySpend - actual);
    const balance = [...accounts].reduce((sum, id) => sum + (balances.get(id) ?? 0), 0) - discretionary;
    points.push({ date, balance });
  }
  return { points, events: all.sort((a, b) => a.date.localeCompare(b.date)), balances, lows, starting, accounts };
}
