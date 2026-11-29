"use client";

import { EntityLogo } from "../../entity-logo";
import { UiIcon } from "../../ui-icon";
import { findBankForAccount, findBrandForMerchant, type CatalogManifest } from "../../../lib/catalog";
import type { TableName } from "../../../lib/tables";
import { emptyFilters, filteredRows, setting, windowLabel, type Window } from "../analytics";
import { amount, dateLabel, money } from "../format";
import type { Row, Screen } from "../types";
import { ScreenLink } from "../workspace-shell";
import { selectionQuery } from "./report-filters";

import { SortableTable } from "../sortable-table";
import { SpendingOverview } from "./spending-overview";

export function SummaryScreen({
  catalog, spent, income, accounts, recent, rows, range, userName, privacyMode,
  onNavigate, onPrivacy, onAdd, onTransaction, onPot, onInspect,
}: {
  catalog: CatalogManifest;
  spent: number;
  income: number;
  accounts: Row[];
  recent: Row[];
  rows: Record<TableName, Row[]>;
  range: Window;
  userName: string;
  privacyMode: boolean;
  onNavigate: (value: Screen, query?: string) => void;
  onPrivacy: () => void;
  onAdd: (table: TableName) => void;
  onTransaction: (row: Row) => void;
  onPot: (row: Row) => void;
  onInspect: (title: string, rows: Row[]) => void;
}) {
  const counted = accounts.filter((account) => !Number(account.excluded_from_total));
  const balance = counted.filter((account) => account.type !== "credit").reduce((total, account) => total + amount(account.balance), 0);
  const owed = counted.filter((account) => account.type === "credit").reduce((total, account) => total + Math.max(0, -amount(account.balance)), 0);
  const orderedAccounts = [...accounts].sort((a, b) => Number(Boolean(Number(b.is_main))) - Number(Boolean(Number(a.is_main))));
  const pots = (rows.pots ?? []).filter((pot) => !pot.archived_at);
  const budget = amount(setting(rows.settings, "monthlyBudgetSen", 0));
  const display = (value: number) => privacyMode ? "••••" : money(value);
  const openTransactions = (type: "expense" | "income", window = range) => onNavigate("transactions",
    selectionQuery({ range: window, filters: { ...emptyFilters, type } }));

  const activity = recent.map((row) => {
    const account = accounts.find((item) => item.id === row.account_id);
    const merchant = (rows.merchants ?? []).find((item) => item.id === row.merchant_id);
    const category = (rows.categories ?? []).find((item) => item.id === row.category_id);
    const name = String(merchant?.display_name || row.note || category?.name || row.type || "Transaction");
    const logo = findBrandForMerchant(catalog, merchant?.brand_id, merchant?.display_name, row.note)
      ?? findBankForAccount(catalog, account?.bank_id, account?.name);
    const prefix = row.type === "income" ? "+" : row.type === "expense" ? "−" : "";
    const value = privacyMode ? "••••" : `${prefix}${money(amount(row.amount_sen))}`;
    return { row, name, logo, value, signedAmount: (row.type === "expense" ? -1 : 1) * amount(row.amount_sen), category: String(category?.name ?? row.type ?? "Transaction") };
  });

  return <div className="home-dashboard">
    <header className="page-head dashboard-intro">
      <div><h1>{userName ? `Welcome back, ${userName}` : "Your money at a glance"}</h1>
        <p className="subtitle">Track your accounts, spending, and savings in one place.</p></div>
      <span className="dashboard-period"><UiIcon name="weekly" size={17} />{windowLabel(range)}</span>
    </header>
    <div className="dashboard-grid">
      <section className="card dashboard-wallet" aria-labelledby="dashboard-wallet-title">
        <div className="dashboard-card-head">
          <h2 id="dashboard-wallet-title"><span><UiIcon name="accounts" size={18} /></span> Account balance</h2>
          <button type="button" className="icon-button wallet-toggle" onClick={onPrivacy} aria-label={privacyMode ? "Show balances" : "Hide balances"}>
            <UiIcon name={privacyMode ? "eye-off" : "eye"} size={19} />
          </button>
        </div>
        <strong className="dashboard-balance">{display(balance)}</strong>
        {owed > 0 && !privacyMode && <p className="dashboard-owed">{money(owed)} owed on credit cards</p>}
        <div className="dashboard-wallet-actions">
          <button type="button" className="button primary" aria-label="Add transaction" onClick={() => onAdd("transactions")}><UiIcon name="plus" size={17} /> Add transaction</button>
          <button type="button" className="button" aria-label="Add commitment" onClick={() => onAdd("commitments")}><UiIcon name="commitments" size={17} /> Commitment</button>
        </div>
        <div className="dashboard-subhead">
          <h3>My accounts</h3>
          <button type="button" className="text-button" aria-label="Add account" onClick={() => onAdd("accounts")}><UiIcon name="plus" size={15} /> Add account</button>
        </div>
        {orderedAccounts.length ? <>
          <ul className="dashboard-accounts">
            {orderedAccounts.slice(0, 4).map((account) => (
              <li key={String(account.id)}>
                <ScreenLink className="wallet-account" screen="accounts" onNavigate={onNavigate}>
                  <EntityLogo entry={findBankForAccount(catalog, account.bank_id, account.name)} name={String(account.name || "Account")} />
                  <span className="wallet-account-name"><strong>{String(account.name || "Account")}</strong>
                    {account.last4 ? <small>•• {String(account.last4)}</small> : null}</span>
                  <strong className="dashboard-account-value">{display(amount(account.balance))}</strong>
                </ScreenLink>
              </li>
            ))}
          </ul>
          <ScreenLink className="text-button dashboard-wallet-link" screen="accounts" onNavigate={onNavigate}>All accounts <UiIcon name="chevron" size={15} /></ScreenLink>
        </> : <p className="subtitle">Add an account to see its balance here.</p>}
      </section>

      <section className="card dashboard-kpi dashboard-expenses" aria-labelledby="dashboard-expenses-title">
        <div className="dashboard-card-head"><h2 id="dashboard-expenses-title"><span><UiIcon name="arrow-up-right" size={18} /></span> Spending</h2></div>
        <strong>{display(spent)}</strong>
        <button type="button" className="text-button" onClick={() => openTransactions("expense")}>View expenses <UiIcon name="chevron" size={15} /></button>
      </section>

      <section className="card dashboard-kpi dashboard-income" aria-labelledby="dashboard-income-title">
        <div className="dashboard-card-head"><h2 id="dashboard-income-title"><span><UiIcon name="arrow-down-left" size={18} /></span> Income</h2></div>
        <strong>{display(income)}</strong>
        <button type="button" className="text-button" onClick={() => openTransactions("income")}>View income <UiIcon name="chevron" size={15} /></button>
      </section>

      <section className="card dashboard-overview" aria-labelledby="dashboard-overview-title">
        <div className="dashboard-card-head">
          <h2 id="dashboard-overview-title"><span><UiIcon name="reports" size={18} /></span> Spending Overview</h2>
          <ScreenLink className="text-button" screen="reports" onNavigate={onNavigate}>Insights</ScreenLink>
        </div>
        <SpendingOverview key={range.start + range.end} range={range} rows={filteredRows(rows.transactions ?? [], range)} categories={rows.categories ?? []} weekly hidden={privacyMode}
          onInspect={(selected, transactions) => onInspect(windowLabel(selected), transactions)} />
      </section>

      <section className="card dashboard-savings" aria-labelledby="dashboard-savings-title">
        <div className="dashboard-card-head">
          <h2 id="dashboard-savings-title"><span><UiIcon name="pots" size={18} /></span> Savings pots</h2>
          <button type="button" className="icon-button" aria-label="Add pot" title="Add pot" onClick={() => onAdd("pots")}><UiIcon name="plus" size={17} /></button>
        </div>
        {pots.length ? <ul className="dashboard-pots">
          {pots.slice(0, 3).map((pot) => {
            const saved = amount(pot.current_balance_sen);
            const target = amount(pot.target_sen);
            return <li key={String(pot.id)}>
              <button type="button" onClick={() => onPot(pot)}>
                <span><strong>{String(pot.name || "Savings pot")}</strong><UiIcon name="chevron" size={15} /></span>
                <small>{display(saved)}{target > 0 && !privacyMode && ` / ${money(target)}`}</small>
                {target > 0 && !privacyMode && <progress aria-label={`Savings progress for ${String(pot.name || "pot")}`} value={Math.max(0, Math.min(target, saved))} max={target} />}
              </button>
            </li>;
          })}
        </ul> : <p className="subtitle">Create a savings pot to track a goal.</p>}
        <div className="dashboard-budget">
          <div className="dashboard-subhead"><h3>Monthly budget</h3>
            {budget > 0 ? <ScreenLink className="text-button" screen="plan" onNavigate={onNavigate}>Manage</ScreenLink>
              : <button type="button" className="text-button" aria-label="Add budget" onClick={() => onAdd("settings")}>Set budget</button>}
          </div>
          {budget > 0 && <>
            <p className="budget-caption"><strong>{display(Math.abs(budget - spent))}</strong> {spent > budget ? "over budget" : "remaining"}</p>
            {!privacyMode && <progress aria-label="Monthly budget used" value={Math.max(0, Math.min(budget, spent))} max={budget} />}
          </>}
        </div>
      </section>

      <section className="card home-activity dashboard-activity" aria-labelledby="dashboard-activity-title">
        <div className="dashboard-card-head">
          <h2 id="dashboard-activity-title"><span><UiIcon name="transactions" size={18} /></span> Recent transactions</h2>
          <ScreenLink className="text-button" screen="transactions" onNavigate={onNavigate}>See all</ScreenLink>
        </div>
        {activity.length ? <SortableTable label="Recent transactions" rows={activity} className="activity-desktop" mobileSort
          columns={[["Activity", (item) => item.name], ["Date", (item) => String(item.row.occurred_at ?? "")],
            ["Category", (item) => item.category], ["Amount", privacyMode ? undefined : (item) => item.signedAmount]]}
          renderRow={({ row, name, logo, value, category }) => <tr key={String(row.id)}>
            <th scope="row"><button className="text-button activity-table-link" type="button" onClick={() => onTransaction(row)}><EntityLogo entry={logo} name={name} />{name}</button></th>
            <td>{dateLabel(row.occurred_at)}</td><td>{category}</td><td>{value}</td>
          </tr>}
          renderMobile={(items) => <ul className="activity-list activity-mobile">
            {items.map(({ row, name, logo, value, category }) => <li key={String(row.id)}>
              <button type="button" className="activity-row" onClick={() => onTransaction(row)}>
                <EntityLogo entry={logo} name={name} />
                <span className="activity-label"><strong>{name}</strong><small>{category}</small></span>
                <span className="activity-end"><strong className={row.type === "income" ? "positive" : undefined}>{value}</strong><small>{dateLabel(row.occurred_at)}</small></span>
              </button>
            </li>)}
          </ul>}
        /> : <div className="home-empty">
          <div><strong>{accounts.length ? "No activity yet" : "Add your first account"}</strong>
            <p>{accounts.length ? "Add a transaction to start tracking activity." : "Start with a bank account, card, or cash wallet."}</p></div>
          <button className="button" type="button" onClick={() => onAdd(accounts.length ? "transactions" : "accounts")}>{accounts.length ? "Add transaction" : "Add account"}</button>
        </div>}
      </section>
    </div>
  </div>;
}
