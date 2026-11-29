"use client";
import { useState } from "react";
import { EntityLogo } from "../../entity-logo";
import { UiIcon } from "../../ui-icon";
import { findCatalogEntry, type CatalogManifest } from "../../../lib/catalog";
import { LABELS, type TableName } from "../../../lib/tables";
import { CategoryIcon, categoryIconOptions } from "../category-icon";
import { Dialog } from "../dialog";
import { amount, hexColour } from "../format";
import type { Row } from "../types";

function readScope(value: unknown): string[] {
  try {
    const parsed = JSON.parse(String(value));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch { return []; }
}

export function RecordEditor({
  catalog,
  table,
  initial,
  rows,
  onClose,
  onSave,
  onAddAccount,
  busy,
  saveError,
}: {
  catalog: CatalogManifest;
  table: TableName;
  initial: Row;
  rows: Record<TableName, Row[]>;
  onClose: () => void;
  onSave: (row: Row) => void;
  onAddAccount: () => void;
  busy: boolean;
  saveError: string;
}) {
  const [form, setForm] = useState<Row>(() => table === "categories"
    ? { icon: "help-circle", limit_reset_weekday: 1, limit_account_ids: null, ...initial }
    : initial);
  const [formError, setFormError] = useState("");
  const transactionFields = ["type", "amount_sen", "occurred_at", "account_id", "to_account_id", "merchant_id", "category_id", "note"];
  const isTransfer = ["transfer", "repayment"].includes(String(form.type));
  const needsAccount = table === "transactions" && !rows.accounts?.length;
  const monthlyBudget = table === "settings" && initial.key === "monthlyBudgetSen";
  const keys = Object.keys(form).filter(
    (field) =>
      !field.startsWith("__") &&
      field !== "id" &&
      field !== "created_at" &&
      field !== "updated_at",
  );
  const numeric = (key: string, value: unknown) =>
    typeof value === "number" ||
    key.endsWith("_sen") ||
    [
      "sort_order",
      "due_day",
      "remind_days_before",
      "paid_before",
      "total_payments",
      "is_main",
      "hidden",
      "excluded_from_total",
      "kept_in_cloud",
      "lat",
      "lng",
    ].includes(key);
  const references: Record<string, TableName> = {
    account_id: "accounts",
    to_account_id: "accounts",
    linked_account_id: "accounts",
    category_id: "categories",
    default_category_id: "categories",
    merchant_id: "merchants",
    commitment_id: "commitments",
    transaction_id: "transactions",
    pot_id: "pots",
  };
  const editing = Boolean(initial.__recordId);
  const title = monthlyBudget ? "Set monthly budget"
    : table === "transactions" ? (editing ? "Edit transaction" : "Add transaction")
      : `${editing ? "Edit" : "Add"} ${({ accounts: "account", categories: "category", commitments: "commitment", pots: "pot", merchants: "merchant" } as Partial<Record<TableName, string>>)[table] ?? "record"}`;
  const fieldLabel = (field: string) => {
    if (table === "categories") {
      if (field === "colour") return "Color";
      if (field === "icon") return "Icon";
      if (field === "kind") return "Category type";
      if (field === "limit_sen") return "Limit (RM)";
    }
    if (table === "merchants") {
      if (field === "brand_id") return "Brand";
      if (field === "lat") return "Latitude";
      if (field === "lng") return "Longitude";
    }
    const label = LABELS[field] ?? field.replaceAll("_", " ");
    return field.endsWith("_sen") ? `${label.replace(" (sen)", "")} (RM)` : label;
  };
  const save = () => {
    try {
      if (table === "settings") {
        const value = JSON.parse(String(form.value));
        if (monthlyBudget && (!Number.isSafeInteger(value) || value < 0)) throw new Error("Enter a valid monthly limit.");
      }
      if (table === "transactions") {
        if (!form.account_id || amount(form.amount_sen) <= 0) throw new Error("Choose an account and enter an amount greater than zero.");
        if (["transfer", "repayment"].includes(String(form.type)) && (!form.to_account_id || form.account_id === form.to_account_id)) {
          throw new Error("Choose a different destination account.");
        }
      }
      if (["accounts", "categories", "commitments", "pots"].includes(table) && !String(form.name ?? "").trim()) {
        throw new Error("Enter a name.");
      }
      setFormError("");
      onSave(form);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Check the form.");
    }
  };
  const renderField = (field: string) => (
      <div
        className={`field ${["note", "extracted_text", "body", "value", "meta", "location_captured_at"].includes(field) ? "full" : ""}`}
        key={field}
      >
        <label htmlFor={`record-${field}`}>{fieldLabel(field)}</label>
        {field === "bank_id" || field === "brand_id" ? (
          <div className="catalog-select">
            <EntityLogo entry={findCatalogEntry(catalog, field === "bank_id" ? "bank" : "brand", form[field])} name={String(form.name ?? form.display_name ?? "?")} />
            <select id={`record-${field}`} value={String(form[field] ?? "")} onChange={(event) => setForm({ ...form, [field]: event.target.value || null })}>
              <option value="">No {field === "bank_id" ? "bank" : "brand"}</option>
              {(field === "bank_id" ? catalog.banks : catalog.brands).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
          </div>
        ) : field === "type" && table === "transactions" ? (
          <select id={`record-${field}`} value={String(form[field] ?? "expense")} onChange={(event) => setForm({ ...form, type: event.target.value, to_account_id: null })}>
            <option value="expense">Expense</option><option value="income">Income</option><option value="transfer">Transfer</option><option value="repayment">Repayment</option>
          </select>
        ) : field === "type" && table === "accounts" ? (
          <select id={`record-${field}`} value={String(form[field] ?? "debit")} onChange={(event) => setForm({ ...form, [field]: event.target.value })}>
            <option value="debit">Bank or debit</option><option value="credit">Credit</option><option value="cash">Cash</option>
          </select>
        ) : field === "kind" && table === "categories" ? (
          <select id={`record-${field}`} value={String(form[field] ?? "spend")} onChange={(event) => setForm({ ...form, [field]: event.target.value })}>
            <option value="spend">Spending</option><option value="inflow">Income</option>
          </select>
        ) : field === "colour" && table === "categories" ? (
          <input className="record-colour-picker" id={`record-${field}`} type="color" value={hexColour(form[field]) ?? "#007586"} onChange={(event) => setForm({ ...form, [field]: event.target.value })} />
        ) : field === "icon" && table === "categories" ? (
          <div className="catalog-select">
            <CategoryIcon row={form} />
            <select id={`record-${field}`} value={categoryIconOptions.some(({ value }) => value === form.icon) ? String(form.icon) : "help-circle"}
              onChange={(event) => setForm({ ...form, icon: event.target.value })}>
              <option value="help-circle">Automatic</option>
              {categoryIconOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        ) : references[field] ? (
          <select id={`record-${field}`} value={String(form[field] ?? "")} onChange={(event) => setForm({ ...form, [field]: event.target.value || null })}>
            <option value="">{field === "account_id" || field === "commitment_id" ? "Choose one" : "None"}</option>
            {(rows[references[field]] ?? []).map((item) => <option key={String(item.id)} value={String(item.id)}>{String(item.name ?? item.display_name ?? item.title ?? (field === "default_category_id" ? "Unnamed category" : item.id))}</option>)}
          </select>
        ) : field.endsWith("_sen") ? (
          <div className="money-field"><span>RM</span><input id={`record-${field}`} type="number" min={field === "amount_sen" || field === "limit_sen" ? "0" : undefined} step="0.01" value={form[field] == null ? "" : (amount(form[field]) / 100).toString()} onChange={(event) => setForm({ ...form, [field]: event.target.value === "" ? null : Math.round(Number(event.target.value) * 100) })} /></div>
        ) : field === "limit_period" ? (
          <select id={`record-${field}`} value={String(form[field] ?? "")} onChange={(event) => setForm({ ...form, [field]: event.target.value || null })}>
            <option value="">Monthly (default)</option><option value="week">Weekly</option><option value="month">Monthly</option>
          </select>
        ) : field === "limit_reset_weekday" ? (
          <select id={`record-${field}`} value={Number(form[field]) >= 1 && Number(form[field]) <= 7 ? String(form[field]) : "1"} onChange={(event) => setForm({ ...form, [field]: Number(event.target.value) })}>
            {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day, index) => <option key={day} value={index + 1}>{day}</option>)}
          </select>
        ) : field === "limit_account_ids" ? (
          <select id={`record-${field}`} multiple value={readScope(form[field])} onChange={(event) => {
            const accounts = Array.from(event.target.selectedOptions, (option) => option.value);
            setForm({ ...form, [field]: accounts.length ? JSON.stringify(accounts) : null });
          }}>
            {(rows.accounts ?? []).map((account) => <option key={String(account.id)} value={String(account.id)}>{String(account.name)}</option>)}
          </select>
        ) : field === "occurred_at" ? (
          <input id={`record-${field}`} type="datetime-local" required value={String(form[field] ?? "").slice(0, 16)} onChange={(event) => setForm({ ...form, [field]: event.target.value })} />
        ) : ["note", "extracted_text", "body", "value", "meta"].includes(
          field,
        ) ? (
          <textarea
            id={`record-${field}`}
            value={form[field] == null ? "" : String(form[field])}
            onChange={(event) =>
              setForm({ ...form, [field]: event.target.value })
            }
            placeholder={
              field === "value"
                ? "Enter valid JSON, such as true or 250000"
                : ""
            }
          />
        ) : (
          <input
            id={`record-${field}`}
            type={numeric(field, form[field]) ? "number" : "text"}
            value={form[field] == null ? "" : String(form[field])}
            placeholder={form[field] == null ? "Optional" : ""}
            onChange={(event) =>
              setForm({
                ...form,
                [field]: numeric(field, form[field])
                  ? event.target.value === ""
                    ? null
                    : Number(event.target.value)
                  : event.target.value,
              })
            }
          />
        )}
      </div>
    );
  const advancedFields = keys.filter((field) => !transactionFields.includes(field));

  return (
    <Dialog className={`modal record-dialog${table === "transactions" ? " transaction-editor" : ""}`} label={title} onClose={() => { if (!busy) onClose(); }}>
      <form onSubmit={(event) => { event.preventDefault(); save(); }}>
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            <div className="subtitle">
              Changes are encrypted before they sync.
            </div>
          </div>
          <button type="button" className="icon-button" disabled={busy} aria-label="Close editor" onClick={onClose}>
            <UiIcon name="close" size={17} />
          </button>
        </div>
        {needsAccount && <div className="banner editor-setup">Add an account before recording a transaction. <button type="button" className="button" onClick={onAddAccount}>Add account</button></div>}
        {(formError || saveError) && <div className="inline-error" role="alert">{formError || saveError}</div>}
        {monthlyBudget ? (
          <div className="field">
            <label htmlFor="budget-value">Monthly limit (RM)</label>
            <input id="budget-value" type="number" min="0" step="0.01" required value={form.value === "" ? "" : amount(form.value) / 100} onChange={(event) => setForm({ ...form, value: event.target.value === "" ? "" : JSON.stringify(Math.round(Number(event.target.value) * 100)) })} />
          </div>
        ) : (
          <div className="form-grid">
            {(table === "transactions" ? transactionFields.filter((field) => keys.includes(field) && (isTransfer || field !== "to_account_id")) : keys).map(renderField)}
          </div>
        )}
        {table === "transactions" && advancedFields.length > 0 && (
          <details className="editor-advanced">
            <summary>More transaction fields</summary>
            <div className="form-grid">{advancedFields.map(renderField)}</div>
          </details>
        )}
        <div className="modal-actions">
          <button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy || needsAccount}>{busy ? "Saving…" : "Save & sync"}</button>
        </div>
      </form>
    </Dialog>
  );
}
