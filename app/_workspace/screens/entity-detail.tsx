"use client";

import { useCallback, useMemo, useState, type CSSProperties } from "react";
import { findBrandForMerchant, type CatalogManifest } from "../../../lib/catalog";
import { EntityLogo } from "../../entity-logo";
import { UiIcon } from "../../ui-icon";
import { asSen, dayKey, emptyFilters, filteredRows, todayKey, windowLabel, type FinanceRows, type Window } from "../analytics";
import { CategoryIcon } from "../category-icon";
import { contrastingText, dateLabel, hexColour, money } from "../format";
import { screenPath, type EntityTable } from "../navigation";
import type { Row } from "../types";
import { DataTable } from "./records";
import { ReportCalendar } from "./report-calendar";
import { ReportFilterPanel, selectionQuery, useReportSelection } from "./report-filters";
import { EmbeddedSpendingMap } from "./spending-map";

export function EntityDetailScreen({ table, entityId, rows, range, catalog, darkMode, privacyMode, onBack, onTransaction }: {
  table: EntityTable;
  entityId: string;
  rows: FinanceRows;
  range: Window;
  catalog: CatalogManifest;
  darkMode: boolean;
  privacyMode: boolean;
  onBack: (query: string) => void;
  onTransaction: (row: Row) => void;
}) {
  const [selection, setSelection] = useReportSelection(range);
  const [date, setDate] = useState("");
  const [location, setLocation] = useState<string[]>([]);
  const category = table === "categories";
  const dimension = category ? "category" : "merchant";
  const entity = (rows[table] ?? []).find((row) => String(row.id) === entityId);
  const name = String((category ? entity?.name : entity?.display_name) || (category ? "Unnamed category" : "Unnamed merchant"));
  const brand = category ? null : findBrandForMerchant(catalog, entity?.brand_id, entity?.display_name);
  const colour = hexColour(brand?.colour) ?? hexColour(entity?.colour);
  const transactions = useMemo(() => filteredRows(rows.transactions ?? [], selection.range, {
    ...selection.filters, [dimension]: entityId,
  }).sort((a, b) => String(b.occurred_at ?? "").localeCompare(String(a.occurred_at ?? ""))), [dimension, entityId, rows.transactions, selection]);
  const activity = useMemo(() => {
    const days = new Map<string, { count: number; amount: number }>();
    for (const row of transactions) {
      const day = dayKey(row);
      const entry = days.get(day) ?? { count: 0, amount: 0 };
      entry.count++;
      entry.amount += asSen(row.amount_sen);
      days.set(day, entry);
    }
    return days;
  }, [transactions]);
  const dayRows = useMemo(() => date ? transactions.filter((row) => dayKey(row) === date) : transactions, [date, transactions]);
  const listed = location.length ? dayRows.filter((row) => location.includes(String(row.id))) : dayRows;
  const pickLocation = useCallback((ids: string[]) => {
    setLocation((current) => current.includes(ids[0]) ? [] : ids);
  }, []);
  const spending = listed.reduce((total, row) => total + (row.type === "expense" ? asSen(row.amount_sen) : 0), 0);
  const calendarTitle = selection.filters.type === "income" || (!selection.filters.type && entity?.kind === "inflow")
    ? "Income calendar"
    : transactions.some((row) => row.type !== "expense") ? "Transaction calendar" : "Spending calendar";
  const collection = category ? "Categories" : "Merchants";
  const backQuery = selectionQuery({ range: selection.range, filters: emptyFilters });
  const backLink = <a className="entity-detail-back" href={`${screenPath(table)}?${backQuery}`} onClick={(event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onBack(backQuery);
  }}><UiIcon name="chevron" size={17} /> {collection}</a>;

  if (!entity) return <div className="entity-detail">
    {backLink}
    <div className="page-head"><div><h1>{category ? "Category unavailable" : "Merchant unavailable"}</h1>
      <p className="subtitle">This record may have been removed or is unavailable on this browser.</p></div></div>
  </div>;

  return <div className="entity-detail">
    {backLink}
    <div className="page-head entity-detail-heading">
      <div className="entity-record-identity" style={colour ? { "--entity-colour": colour, "--entity-foreground": contrastingText(colour) } as CSSProperties : undefined}>
        {category ? <CategoryIcon row={entity} /> : <div className="entity-brand-tile"><EntityLogo entry={brand} name={name} /></div>}
        <h1>{name}</h1>
      </div>
    </div>
    <div className="entity-detail-filters">
      <ReportFilterPanel rows={rows} selection={selection} fallback={range} lockedDimension={dimension} onChange={(next) => {
        setSelection(next);
        setDate("");
        setLocation([]);
      }} />
      <span className="entity-period-label" role="status"><UiIcon name="weekly" size={17} />{windowLabel(selection.range)}</span>
    </div>
    <div className="entity-detail-widgets">
      <ReportCalendar title={calendarTitle} range={selection.range} activity={activity} selectedDate={date}
        preferredMonth={transactions[0] ? dayKey(transactions[0]).slice(0, 7) : todayKey().slice(0, 7)}
        onSelect={(next) => {
          setDate(next === date ? "" : next);
          setLocation([]);
        }} />
      <EmbeddedSpendingMap transactions={dayRows} rows={rows} catalog={catalog} darkMode={darkMode} privacyMode={privacyMode}
        activeId={location[0]} onPick={pickLocation} />
    </div>
    <section aria-labelledby="entity-detail-transactions">
      <div className="entity-detail-list-head">
        <div><h2 id="entity-detail-transactions">Transactions</h2>
          <p className="subtitle" role="status">{listed.length} {listed.length === 1 ? "transaction" : "transactions"}
            {listed.some((row) => row.type === "expense") && <> · <span className="sensitive-value">{money(spending)}</span> spent</>}
          </p>
        </div>
        <div className="entity-detail-selections">
          {date && <button type="button" className="button" aria-label="Clear selected day" onClick={() => { setDate(""); setLocation([]); }}>
            {dateLabel(`${date}T12:00:00`)} <UiIcon name="close" size={15} />
          </button>}
          {location.length > 0 && <button type="button" className="button" onClick={() => setLocation([])}>Clear map selection <UiIcon name="close" size={15} /></button>}
        </div>
      </div>
      <div className="card table-card">
        <DataTable table="transactions" rows={listed} allRows={rows} catalog={catalog} onSelect={onTransaction} />
      </div>
    </section>
  </div>;
}
