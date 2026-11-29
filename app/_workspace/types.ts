import type { TableName } from "../../lib/tables";

export type Row = Record<string, unknown>;
export type Screen =
  | "summary"
  | "reports"
  | "map"
  | "forecast"
  | "planning-records"
  | "budgets"
  | "plan"
  | "weekly-recap"
  | "ai-budget"
  | "plans"
  | "tax"
  | "will"
  | TableName
  | "profile"
  | "preferences"
  | "devices";
export type Session = { id: string; label: string; createdAt: string };
