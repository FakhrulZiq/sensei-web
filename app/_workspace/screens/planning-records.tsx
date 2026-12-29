"use client";

import { useState, type FormEvent } from "react";
import { UiIcon, type IconName } from "../../ui-icon";
import { PlanningHeading } from "../planning-ui";
import { accountMovement, addDays, asSen, dayKey, filteredRows, todayKey, totals, validDay, type FinanceRows } from "../analytics";
import { dateLabel, downloadCsv, money } from "../format";
import { categoryTransactions, datedRecord, ofKind, payoffMonths, planningPrefix, planningRows, type PlanningRow, type StoredPlanningRow } from "../planning-records";
import type { Row } from "../types";

const sections = {
  split: "Split transactions", receipt: "Receipt line items", pot: "Pot movements", statement: "Reconciliation",
  credit: "Credit statements", loan: "Loan terms", household: "Household budgets", approval: "Approval history",
} as const;
type Kind = keyof typeof sections;
const icons: Record<Kind, IconName> = {
  split: "transactions", receipt: "receipts", pot: "pots", statement: "accounts",
  credit: "payments", loan: "commitments", household: "budgets", approval: "history",
};
const signed = new Set<Kind>(["statement"]);
const recordKey = (record: PlanningRow) => record.kind === "split" ? `${planningPrefix}split:${record.transaction}` : planningPrefix + crypto.randomUUID();

export function PlanningRecordsScreen({ rows, busy, onSave, onTransaction }: {
  rows: FinanceRows;
  busy: boolean;
  onSave: (row: Row) => Promise<boolean>;
  onTransaction: (row: Row) => void;
}) {
  const [kind, setKind] = useState<Kind>("split");
  const all = planningRows(rows.settings);
  const entries = all.filter((row) => row.kind === kind).sort((a, b) => datedRecord(b).localeCompare(datedRecord(a)));
  const transactions = rows.transactions ?? [];
  const accounts = rows.accounts ?? [];
  const categories = rows.categories ?? [];
  const household = all.filter((row) => row.kind === "household");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [target, setTarget] = useState("");
  const [splitLines, setSplitLines] = useState([{ category: "", amount: "" }, { category: "", amount: "" }]);
  const tx = transactions.find((row) => row.id === target);
  const [extra, setExtra] = useState("");
  const save = async (record: PlanningRow, key = recordKey(record)) => onSave({ key, value: JSON.stringify(record) });
  const choose = (next: Kind) => { setError(""); setSaved(false); setTarget(""); setSplitLines([{ category: "", amount: "" }, { category: "", amount: "" }]); setExtra(""); setKind(next); };
  const requireDate = (date: string) => { if (!validDay(date)) throw new Error("Enter a valid date."); return date; };
  const amountOf = (value: string, negative = false) => {
    const amount = Math.round(Number(value) * 100);
    if (!Number.isSafeInteger(amount) || !amount || (!negative && amount < 0)) throw new Error("Enter a valid amount in RM.");
    return amount;
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaved(false);
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const title = text("title");
    const date = text("date");
    const amount = () => amountOf(text("amount"), signed.has(kind));
    try {
      let record: PlanningRow;
      switch (kind) {
        case "split": {
          const lines = splitLines.map((line) => ({ category: line.category, amount: amountOf(line.amount) }));
          if (!tx || lines.reduce((sum, row) => sum + row.amount, 0) !== asSen(tx.amount_sen)) throw new Error("Split amounts must add up to the transaction exactly.");
          record = { kind, transaction: target, lines };
          break;
        }
        case "receipt": record = { kind, transaction: target, title, amount: amount() }; break;
        case "pot": record = { kind, pot: target, date: requireDate(date), movement: text("movement") === "withdrawal" ? "withdrawal" : "contribution", amount: amount() }; break;
        case "statement": record = { kind, account: target, date: requireDate(date), title, amount: amount() }; break;
        case "credit": record = { kind, account: target, date: requireDate(date), amount: Number(text("amount")) === 0 ? 0 : amountOf(text("amount"), true), limit: amountOf(text("limit")) }; break;
        case "loan": record = { kind, commitment: target, date: requireDate(date), principal: amount(), rate: Math.max(0, Number(text("rate"))), fee: Math.max(0, Math.round(Number(text("fee")) * 100)) }; break;
        case "household": {
          const end = requireDate(text("end"));
          if (end < requireDate(date)) throw new Error("The end date must follow the start date.");
          const selected = data.getAll("categories").map(String);
          if (!selected.length) throw new Error("Select at least one category.");
          record = { kind, date, end, title, amount: amount(), categories: selected };
          break;
        }
        case "approval": record = { kind, plan: target, date: requireDate(date), reviewer: text("reviewer"), status: text("status") === "approved" ? "approved" : "declined", title }; break;
      }
      setError("");
      if (await save(record)) {
        setSaved(true);
        form.reset();
        setTarget("");
        setSplitLines([{ category: "", amount: "" }, { category: "", amount: "" }]);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Check the record and try again."); }
  };

  const targets = kind === "split" || kind === "receipt" ? transactions.filter((row) => row.type === "expense" || row.type === "income").map((row) => ({
    id: row.id, name: `${dateLabel(row.occurred_at)} · ${String(row.note || rows.merchants?.find((item) => item.id === row.merchant_id)?.display_name || row.type)}`,
  })) : kind === "pot" ? rows.pots ?? []
    : kind === "loan" ? (rows.commitments ?? []).filter((row) => row.kind === "loan")
      : kind === "statement" ? accounts : kind === "credit" ? accounts.filter((row) => row.type === "credit")
        : kind === "approval" ? household.map((row) => ({ id: row.key, name: row.title })) : [];
  const targetLabel = kind === "split" || kind === "receipt" ? "Transaction" : kind === "pot" ? "Pot" : kind === "loan" ? "Loan" : kind === "approval" ? "Household budget" : "Account";

  function renderRecord(entry: StoredPlanningRow) {
    switch (entry.kind) {
      case "split": {
        const original = transactions.find((row) => row.id === entry.transaction);
        return <><strong>{original ? String(original.note || original.type) : "Unavailable transaction"}</strong>
          <ul>{entry.lines.map((line, index) => <li key={index}>{String(categories.find((row) => row.id === line.category)?.name ?? "Uncategorised")} · <span className="sensitive-value">{money(line.amount)}</span></li>)}</ul>
          {original && <button className="text-button" onClick={() => onTransaction(original)}>View transaction</button>}</>;
      }
      case "receipt": {
        const original = transactions.find((row) => row.id === entry.transaction);
        return <><strong>{entry.title}</strong><p className="sensitive-value">{money(entry.amount)}</p>{original && <button className="text-button" onClick={() => onTransaction(original)}>View transaction</button>}</>;
      }
      case "pot": return <><strong>{String(rows.pots?.find((row) => row.id === entry.pot)?.name ?? "Pot")}</strong><p>{entry.movement} · {dateLabel(entry.date)} · <span className="sensitive-value">{money(entry.amount)}</span></p></>;
      case "statement": {
        const linked = transactions.find((row) => row.id === entry.match);
        const used = new Set(all.filter(ofKind("statement")).filter((row) => row.key !== entry.key && row.account === entry.account).map((row) => row.match));
        const candidates = transactions.filter((row) => !used.has(String(row.id)) && dayKey(row) === entry.date && accountMovement(row, entry.account) === entry.amount);
        return <><strong>{entry.title}</strong><p>{dateLabel(entry.date)} · <span className="sensitive-value">{money(entry.amount)}</span> · {linked ? "Matched" : "Unmatched"}</p>
          {linked ? <><button className="text-button" onClick={() => onTransaction(linked)}>View matched transaction</button> <button className="button" disabled={busy} onClick={() => void save({ ...entry, match: undefined }, entry.key)}>Clear match</button></>
            : candidates.length ? <label className="field">Match ledger transaction<select aria-label="Match ledger transaction" value="" disabled={busy} onChange={(event) => { if (event.target.value) void save({ ...entry, match: event.target.value }, entry.key); }}><option value="">Choose a match</option>{candidates.map((row) => <option key={String(row.id)} value={String(row.id)}>{String(row.note || rows.merchants?.find((item) => item.id === row.merchant_id)?.display_name || row.type)}</option>)}</select></label>
              : <p className="subtitle">No ledger entry matches this account, date and amount.</p>}</>;
      }
      case "credit": return <><strong>{String(accounts.find((row) => row.id === entry.account)?.name ?? "Credit account")}</strong><p>{dateLabel(entry.date)} · <span className="sensitive-value">{money(entry.amount)} of {money(entry.limit)}</span> · {Math.round(Math.max(0, entry.amount) / entry.limit * 100)}% utilisation</p></>;
      case "loan": {
        const loan = (rows.commitments ?? []).find((row) => row.id === entry.commitment);
        const payment = asSen(loan?.amount_sen);
        const modeled = payoffMonths(entry.principal, entry.rate, payment + Math.max(0, Math.round(Number(extra) * 100)), entry.fee);
        return <><strong>{String(loan?.name ?? "Loan")}</strong><p>{dateLabel(entry.date)} · <span className="sensitive-value">{money(entry.principal)} principal</span> · {entry.rate}% annual rate</p><p className="subtitle">{modeled ? `${modeled.months} estimated payments with ${money(modeled.interest)} estimated interest at the current assumption.` : "The payment assumption does not cover the modeled charges, or the loan amount is unavailable."}</p></>;
      }
      case "household": {
        const allocations = categoryTransactions(transactions, rows.settings);
        const actual = totals(filteredRows(allocations, { start: entry.date, end: addDays(entry.end, 1) }).filter((row) => entry.categories.includes(String(row.category_id ?? "none")))).expense;
        const last = all.filter(ofKind("approval")).filter((row) => row.plan === entry.key).sort((a, b) => b.date.localeCompare(a.date)).at(0);
        return <><strong>{entry.title}</strong><p>{dateLabel(entry.date)} – {dateLabel(entry.end)} · <span className="sensitive-value">{money(actual)} of {money(entry.amount)}</span> · {last?.status ?? "Awaiting review"}</p></>;
      }
      case "approval": return <><strong>{household.find((row) => row.key === entry.plan)?.title ?? "Household budget"} · {entry.status}</strong><p>{entry.reviewer} · {dateLabel(entry.date)}{entry.title ? ` · ${entry.title}` : ""}</p></>;
    }
  }

  return <>
    <PlanningHeading title="Planning records" icon="categories" detail="Record splits, statements and other details that sit alongside your transactions." />
    <div className="planning-record-tabs" role="group" aria-label="Planning record types">
      {(Object.entries(sections) as [Kind, string][]).map(([id, name]) =>
        <button className="planning-nav-link" type="button" key={id} aria-pressed={kind === id} onClick={() => choose(id)}>
          <UiIcon name={icons[id]} size={17} />{name}
        </button>)}
    </div>
    <div className="planning-record-layout">
      <section className="card planning-form-card"><div className="report-section-head"><h2 className="card-title">{sections[kind]}</h2></div>
        <form onSubmit={(event) => void submit(event)} onChange={() => setSaved(false)} key={kind}>
          <div className="report-fields">
            {kind !== "household" && <label className="field">{targetLabel}<select aria-label={targetLabel} value={target} required onChange={(event) => {
              setTarget(event.target.value);
              if (kind === "split") {
                const existing = all.find((row) => row.kind === "split" && row.transaction === event.target.value);
                setSplitLines(existing?.kind === "split" ? existing.lines.map((line) => ({ category: line.category, amount: String(line.amount / 100) })) : [{ category: "", amount: "" }, { category: "", amount: "" }]);
              }
            }}><option value="">Choose</option>{targets.map((row) => <option key={String(row.id)} value={String(row.id)}>{String(row.name)}</option>)}</select></label>}
            {["receipt", "statement", "household", "approval"].includes(kind) && <label className="field">{kind === "approval" ? "Decision note" : "Description"}<input name="title" required={kind !== "approval"} maxLength={120} /></label>}
            {kind !== "split" && kind !== "receipt" && <label className="field">{kind === "household" ? "Start" : "Date"}<input name="date" type="date" defaultValue={todayKey()} required /></label>}
            {!["split", "approval"].includes(kind) && <label className="field">{kind === "loan" ? "Principal" : kind === "credit" ? "Statement balance" : "Amount"} (RM)<input name="amount" type="number" min={signed.has(kind) || kind === "credit" ? undefined : "0.01"} step="0.01" required /></label>}
            {kind === "credit" && <label className="field">Credit limit (RM)<input name="limit" type="number" min="0.01" step="0.01" required /></label>}
            {kind === "loan" && <><label className="field">Annual rate (%)<input name="rate" type="number" min="0" step="0.01" required /></label><label className="field">Monthly fee (RM)<input name="fee" type="number" min="0" step="0.01" defaultValue="0" required /></label></>}
            {kind === "pot" && <label className="field">Movement<select name="movement"><option value="contribution">Contribution</option><option value="withdrawal">Withdrawal</option></select></label>}
            {kind === "household" && <><label className="field">End<input name="end" type="date" defaultValue={todayKey()} required /></label><fieldset className="planning-checkboxes"><legend>Included categories</legend>{categories.filter((row) => row.kind !== "inflow").map((row) => <label key={String(row.id)}><input type="checkbox" name="categories" value={String(row.id)} /> {String(row.name)}</label>)}</fieldset></>}
            {kind === "approval" && <><label className="field">Reviewer name<input name="reviewer" required maxLength={80} /></label><label className="field">Decision<select name="status"><option value="approved">Approved</option><option value="declined">Declined</option></select></label></>}
          </div>
          {kind === "split" && <div className="split-fields planning-split-fields">
            <p className="subtitle">{tx ? <>Allocate <strong className="sensitive-value">{money(asSen(tx.amount_sen))}</strong> across categories.</> : "Choose the original transaction to allocate its amount."}</p>
            {splitLines.map((line, index) => <div className="split-line" key={index}>
              <label className="field">Category {index + 1}<select aria-label={`Category ${index + 1}`} value={line.category} onChange={(event) => setSplitLines((lines) => lines.map((item, row) => row === index ? { ...item, category: event.target.value } : item))}><option value="">Uncategorised</option>{categories.filter((row) => tx?.type === "income" ? row.kind === "inflow" : row.kind !== "inflow").map((row) => <option key={String(row.id)} value={String(row.id)}>{String(row.name)}</option>)}</select></label>
              <label className="field">Amount (RM)<input type="number" min="0.01" step="0.01" required value={line.amount} onChange={(event) => setSplitLines((lines) => lines.map((item, row) => row === index ? { ...item, amount: event.target.value } : item))} /></label>
              {splitLines.length > 2 && <button type="button" className="button" onClick={() => setSplitLines((lines) => lines.filter((_, row) => row !== index))} aria-label={`Remove split line ${index + 1}`}>Remove</button>}
            </div>)}
            <button type="button" className="button" onClick={() => setSplitLines((lines) => [...lines, { category: "", amount: "" }])}>Add split line</button>
          </div>}
          {kind === "statement" && <p className="subtitle">Use a negative amount for money leaving the account. Exact matches use the account, date and signed amount.</p>}
          {kind === "approval" && <p className="subtitle">Record a decision made outside SakuTera. Reviewer names are entered by the account owner.</p>}
          {error && <p className="inline-error" role="alert">{error}</p>}
          <div className="report-actions"><button className="button primary" type="submit" disabled={busy}>Save record</button>{saved && <span className="planning-status" data-tone="positive" role="status">Record saved</span>}</div>
        </form>
      </section>
      <section className="card planning-records-panel">
        <div className="report-section-head"><div><h2 className="card-title">Saved records</h2><p className="subtitle">{entries.length} {entries.length === 1 ? "record" : "records"}</p></div><button className="button" disabled={!entries.length} onClick={() => downloadCsv(`sensei-${kind}-records.csv`, entries.map((entry) => ({ ...entry, details: JSON.stringify(entry) })))}>Export records</button></div>
        {kind === "loan" && <label className="field">Extra monthly payment (RM)<input type="number" min="0" step="0.01" value={extra} onChange={(event) => setExtra(event.target.value)} /></label>}
        {entries.length ? <ul className="planning-list">{entries.map((entry) => <li key={entry.key}>{renderRecord(entry)}{entry.kind !== "approval" && <button className="text-button planning-remove" type="button" disabled={busy} onClick={() => { if (window.confirm("Remove this planning record?")) void onSave({ key: entry.key, value: "null" }); }}>Remove record</button>}</li>)}</ul> : <p className="empty">No saved records in this section yet.</p>}
      </section>
    </div>
  </>;
}
