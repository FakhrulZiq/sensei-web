import { asSen, validDay } from "./analytics";
import type { Row } from "./types";

export type PlanningRow =
  | { kind: "split"; transaction: string; lines: { category: string; amount: number }[] }
  | { kind: "receipt"; transaction: string; title: string; amount: number }
  | { kind: "pot"; pot: string; date: string; movement: "contribution" | "withdrawal"; amount: number }
  | { kind: "statement"; account: string; date: string; amount: number; title: string; match?: string }
  | { kind: "credit"; account: string; date: string; amount: number; limit: number }
  | { kind: "loan"; commitment: string; date: string; principal: number; rate: number; fee: number }
  | { kind: "household"; title: string; date: string; end: string; amount: number; categories: string[] }
  | { kind: "approval"; plan: string; date: string; reviewer: string; status: "approved" | "declined"; title: string };

export type StoredPlanningRow = PlanningRow & { key: string };
export function ofKind<K extends PlanningRow["kind"]>(kind: K) {
  return (row: StoredPlanningRow): row is Extract<StoredPlanningRow, { kind: K }> => row.kind === kind;
}

export const planningPrefix = "webPlanningV1:";

export function planningRows(settings: Row[] = []) {
  return settings.flatMap<StoredPlanningRow>((row) => {
    const key = String(row.key ?? "");
    if (!key.startsWith(planningPrefix)) return [];
    try {
      const value = JSON.parse(String(row.value)) as PlanningRow | null;
      return value && typeof value === "object" && value.kind ? [{ ...value, key }] : [];
    } catch { return []; }
  });
}

/** Allocations affect category reporting. The actual account ledger keeps the original transaction. */
export function categoryTransactions(transactions: Row[], settings?: Row[]) {
  const splits = new Map(planningRows(settings).filter((row) => row.kind === "split").map((row) => [row.transaction, row.lines]));
  return transactions.flatMap<Row>((row) => {
    const lines = splits.get(String(row.id));
    if (!lines?.length || lines.some((line) => asSen(line.amount) <= 0) || lines.reduce((sum, line) => sum + asSen(line.amount), 0) !== asSen(row.amount_sen)) return [row];
    return lines.map((line, index) => ({
      ...row,
      id: `${row.id}:split:${index}`,
      __recordId: `${row.id}:split:${index}`,
      __sourceId: row.id,
      source_transaction_id: row.id,
      category_id: line.category || null,
      amount_sen: asSen(line.amount),
    }));
  });
}

export function payoffMonths(principal: number, annualRate: number, payment: number, monthlyFee: number) {
  let balance = principal;
  let interest = 0;
  if (balance <= 0 || payment <= monthlyFee) return null;
  for (let months = 1; months <= 600; months++) {
    const charge = Math.round(balance * annualRate / 1200);
    if (payment <= charge + monthlyFee) return null;
    interest += charge;
    balance -= payment - charge - monthlyFee;
    if (balance <= 0) return { months, interest };
  }
  return null;
}

export const datedRecord = (row: StoredPlanningRow) => "date" in row && validDay(row.date) ? row.date : "";
