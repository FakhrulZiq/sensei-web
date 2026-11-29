import type { IconName } from "../ui-icon";
import { TABLES } from "../../lib/tables";
import type { Screen } from "./types";

type NavItem = { id: Screen; label: string; symbol: IconName };

export const primaryNav: NavItem[] = [
  { id: "summary", label: "Home", symbol: "home" },
  { id: "plan", label: "Plan", symbol: "budgets" },
  { id: "reports", label: "Insights", symbol: "reports" },
  { id: "profile", label: "Profile", symbol: "profile" },
];

export const planNav: NavItem[] = [
  { id: "plan", label: "Budgets", symbol: "budgets" },
  { id: "commitments", label: "Commitments", symbol: "commitments" },
  { id: "pots", label: "Pots", symbol: "pots" },
  { id: "forecast", label: "Forecast", symbol: "reports" },
];

export const morePlanningNav: NavItem[] = [
  { id: "weekly-recap", label: "Weekly recap", symbol: "weekly" },
  { id: "planning-records", label: "Planning records", symbol: "categories" },
  { id: "tax", label: "Tax organiser", symbol: "tax" },
  { id: "will", label: "Will organiser", symbol: "will" },
  { id: "commitment_payments", label: "Scheduled payments", symbol: "payments" },
  { id: "pot_updates", label: "Pot history", symbol: "history" },
];

export const groups: { title: string; items: NavItem[] }[] = [
  {
    title: "Overview",
    items: [
      primaryNav[0],
      { id: "transactions", label: "Transactions", symbol: "transactions" },
      { id: "accounts", label: "Accounts", symbol: "accounts" },
      primaryNav[2],
    ],
  },
  {
    title: "Planning",
    items: [
      ...planNav,
      ...morePlanningNav,
    ],
  },
  {
    title: "Manage",
    items: [
      { id: "map", label: "Spending map", symbol: "map" },
      { id: "categories", label: "Categories", symbol: "categories" },
      { id: "merchants", label: "Merchants", symbol: "merchants" },
      { id: "receipts", label: "Receipts", symbol: "receipts" },
      { id: "merchant_printed_names", label: "Merchant aliases", symbol: "aliases" },
      { id: "preferences", label: "Settings", symbol: "preferences" },
      { id: "devices", label: "Linked browsers", symbol: "devices" },
    ],
  },
];

export const screenIds = [...new Set<Screen>([
  ...groups.flatMap((group) => group.items.map((item) => item.id)),
  ...primaryNav.map((item) => item.id), ...TABLES, "notifications", "budgets", "ai-budget", "plans",
])];

export function isScreen(value: string): value is Screen {
  return screenIds.some((screen) => screen === value);
}

export function screenPath(screen: Screen) {
  return screen === "summary" ? "/" : `/${screen}`;
}

export type EntityTable = "categories" | "merchants";

export function isEntityTable(screen: string): screen is EntityTable {
  return screen === "categories" || screen === "merchants";
}

export function entityPath(table: EntityTable, id: string, query = "") {
  return `${screenPath(table)}/${encodeURIComponent(id)}${query ? `?${query}` : ""}`;
}

export function isPlanScreen(screen: Screen) {
  return screen === "budgets" || [...planNav, ...morePlanningNav].some((item) => item.id === screen);
}
