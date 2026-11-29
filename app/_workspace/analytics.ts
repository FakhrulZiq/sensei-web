import type { TableName } from "../../lib/tables";
import type { Row } from "./types";

export type FinanceRows = Partial<Record<TableName, Row[]>>;
export type Window = { start: string; end: string };
export type ReportFilters = { account: string; category: string; merchant: string; type: string };
export const emptyFilters: ReportFilters = { account: "", category: "", merchant: "", type: "" };
const DAY = 86_400_000;
const dateFormat = new Intl.DateTimeFormat("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const dayKey = (row: Row) => String(row.occurred_at ?? "").slice(0, 10);
export const todayKey = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const civil = (date: string) => new Date(`${date}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);
export const validDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(+civil(value)) && iso(civil(value)) === value;
export const addDays = (date: string, days: number) => iso(new Date(+civil(date) + days * DAY));
export const daysBetween = (start: string, end: string) => Math.round((+civil(end) - +civil(start)) / DAY);
export const windowLabel = ({ start, end }: Window) => `${dateFormat.format(civil(start))} – ${dateFormat.format(civil(addDays(end, -1)))}`;
export const inWindow = (date: string, { start, end }: Window) => date >= start && date < end;
export const asSen = (value: unknown) => Number.isSafeInteger(Number(value ?? 0)) ? Number(value ?? 0) : 0;

export function setting<T>(rows: Row[] = [], key: string, fallback: T): T {
  const row = rows.find((item) => item.key === key);
  if (!row) return fallback;
  try { return JSON.parse(String(row.value)) ?? fallback; } catch { return fallback; }
}

export function monthShift(month: string, offset: number) {
  const [year, number] = month.split("-").map(Number);
  return iso(new Date(Date.UTC(year, number - 1 + offset, 1))).slice(0, 7);
}

function monthlyDate(month: string, day: number) {
  const [year, number] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return `${month}-${String(Math.min(last, Math.max(1, day))).padStart(2, "0")}`;
}

export function paydaySetting(rows: Row[] = []) {
  const day = asSen(setting(rows, "paydayDay", 0));
  return day >= 1 && day <= 31 ? day : 0;
}

export function budgetPayday(rows: Row[] = []) {
  return setting<boolean>(rows, "budgetFromPayday", false) === true ? paydaySetting(rows) : 0;
}

export function budgetWindow(month: string, payday = 0): Window {
  return payday
    ? { start: monthlyDate(monthShift(month, -1), payday), end: monthlyDate(month, payday) }
    : { start: `${month}-01`, end: `${monthShift(month, 1)}-01` };
}

export function currentCycle(today: string, payday = 0) {
  const month = today.slice(0, 7);
  return payday && today >= monthlyDate(month, payday) ? monthShift(month, 1) : month;
}

export function weeklyWindow(anchor: string, weekday: number): Window {
  const reset = weekday >= 1 && weekday <= 7 ? weekday : 1;
  const start = addDays(anchor, -((civil(anchor).getUTCDay() + 7 - reset) % 7));
  return { start, end: addDays(start, 7) };
}

export function comparisonWindow(current: Window, previous: Window, today: string): Window {
  const todayEnd = addDays(today, 1);
  if (current.end <= todayEnd) return previous;
  return { ...previous, end: addDays(previous.start, Math.min(daysBetween(previous.start, previous.end), Math.max(0, daysBetween(current.start, todayEnd)))) };
}

export function filteredRows(transactions: Row[], range: Window, filters: ReportFilters = emptyFilters) {
  return transactions.filter((row) =>
    inWindow(dayKey(row), range) &&
    (!filters.type || row.type === filters.type) &&
    (!filters.account || row.account_id === filters.account || row.to_account_id === filters.account) &&
    (!filters.category || (row.category_id ?? "none") === filters.category) &&
    (!filters.merchant || (row.merchant_id ?? "none") === filters.merchant));
}

export function totals(transactions: Row[]) {
  let income = 0;
  let expense = 0;
  let transfers = 0;
  let repayments = 0;
  for (const row of transactions) {
    const value = asSen(row.amount_sen);
    if (row.type === "income") income += value;
    if (row.type === "expense") expense += value;
    if (row.type === "transfer" || row.type === "repayment") transfers += value;
    if (row.type === "repayment") repayments += value;
  }
  return { income, expense, transfers, repayments, net: income - expense };
}

export function spendingStats(rows: Row[]) {
  const values = rows.map((row) => asSen(row.amount_sen)).sort((a, b) => a - b);
  const count = values.length;
  const total = values.reduce((sum, value) => sum + value, 0);
  return {
    total, count, average: count ? Math.round(total / count) : 0,
    median: count ? Math.round((values[Math.floor((count - 1) / 2)] + values[Math.floor(count / 2)]) / 2) : 0,
    largest: values.at(-1) ?? 0,
    activeDays: new Set(rows.map(dayKey)).size,
  };
}

export function groupRows<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

export function accountMovement(row: Row, id: unknown) {
  const value = asSen(row.amount_sen);
  if (row.type === "transfer" || row.type === "repayment") return (row.to_account_id === id ? value : 0) - (row.account_id === id ? value : 0);
  if (row.account_id !== id) return 0;
  return row.type === "income" ? value : row.type === "expense" ? -value : 0;
}

export const openingBalance = (account: Row) => asSen(account.opening_balance_sen) * (account.type === "credit" ? -1 : 1);

export function accountOpeningDate(account: Row, transactions: Row[]) {
  const record = String(account.created_at ?? "").slice(0, 10);
  if (!validDay(record)) return "";
  return transactions.reduce((first, row) => {
    const day = dayKey(row);
    return day && (!first || day < first) && (row.account_id === account.id || row.to_account_id === account.id) ? day : first;
  }, record);
}

export function accountBalance(account: Row, transactions: Row[], before: string) {
  const opened = accountOpeningDate(account, transactions);
  if (opened && opened >= before) return 0;
  return transactions.reduce((sum, row) => dayKey(row) < before ? sum + accountMovement(row, account.id) : sum, openingBalance(account));
}

export function limitRows(transactions: Row[], category: Row, range: Window) {
  let accounts: string[] | null = null;
  try {
    const list = typeof category.limit_account_ids === "string" ? JSON.parse(category.limit_account_ids) : category.limit_account_ids;
    if (Array.isArray(list)) accounts = list.map(String);
  } catch { /* Older settings can contain malformed account scopes. */ }
  return transactions.filter((row) => row.category_id === category.id
    && row.type === (category.kind === "inflow" ? "income" : "expense")
    && (!accounts || accounts.includes(String(row.account_id))) && inWindow(dayKey(row), range));
}

export type BudgetSnapshot = { month: string; capturedAt: string; window: Window; payday: number; limit: number; categories: Row[] };
export const snapshotKey = (month: string) => `webBudgetSnapshot:${month}`;

export function budgetSnapshot(rows: Row[] | undefined, month: string) {
  const snapshot = setting<BudgetSnapshot | null>(rows, snapshotKey(month), null);
  return snapshot?.month === month && Array.isArray(snapshot.categories) && validDay(snapshot.window?.start ?? "") && validDay(snapshot.window?.end ?? "")
    ? snapshot : null;
}

export function budgetLimits(categories: Row[], transactions: Row[], cycle: Window, previous: Window, today: string, focus?: string, explicitComparison = false) {
  const anchor = focus && inWindow(focus, cycle) ? focus : today < cycle.start ? cycle.start : today >= cycle.end ? addDays(cycle.end, -1) : today;
  return categories.filter((row) => asSen(row.limit_sen) > 0 && !Number(row.hidden)).map((category) => {
    const weekly = category.limit_period === "week";
    const range = weekly ? weeklyWindow(anchor, asSen(category.limit_reset_weekday)) : cycle;
    const prior = !weekly ? previous : explicitComparison
      ? weeklyWindow(addDays(previous.start, Math.min(daysBetween(cycle.start, anchor), daysBetween(previous.start, previous.end) - 1)), asSen(category.limit_reset_weekday))
      : { start: addDays(range.start, -7), end: range.start };
    const contributing = limitRows(transactions, category, range);
    const priorRows = limitRows(transactions, category, comparisonWindow(range, prior, today));
    const planned = asSen(category.limit_sen);
    return {
      category, range, weekly, planned, contributing,
      actual: spendingStats(contributing).total, previous: spendingStats(priorRows).total,
      elapsed: Math.max(0, Math.min(daysBetween(range.start, range.end), daysBetween(range.start, addDays(today, 1)))),
    };
  });
}

export function coordinates(row: Row): [number, number] | null {
  if (row.lng == null || row.lat == null || row.lng === "" || row.lat === "") return null;
  const lat = Number(row.lat);
  const lng = Number(row.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 85.051129 && Math.abs(lng) <= 180 ? [lng, lat] : null;
}

export function receiptIndex(rows: FinanceRows) {
  const receipts = rows.receipts ?? [];
  const byTransaction = new Map(receipts.map((receipt) => [String(receipt.transaction_id), receipt]));
  const byId = new Map(receipts.map((receipt) => [String(receipt.id), receipt]));
  return (transaction: Row) => byTransaction.get(String(transaction.id)) ?? byId.get(String(transaction.receipt_id));
}
