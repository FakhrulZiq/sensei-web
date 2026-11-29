"use client";

import type { CatalogManifest } from "../../../lib/catalog";
import { Dialog } from "../dialog";
import { asSen, totals, type FinanceRows } from "../analytics";
import { downloadCsv, money } from "../format";
import type { Row } from "../types";
import { DataTable } from "./records";

export function ReportDrilldown({ title, transactions, rows, catalog, onClose, onSelect }: {
  title: string;
  transactions: Row[];
  rows: FinanceRows;
  catalog: CatalogManifest;
  onClose: () => void;
  onSelect: (row: Row) => void;
}) {
  const { income, expense, transfers } = totals(transactions);
  return <Dialog className="modal report-drilldown" label={title} onClose={onClose}>
    <header className="report-section-head">
      <div><h2>{title}</h2><p className="subtitle">{transactions.length} source rows</p></div>
      <button className="button" onClick={onClose}>Close</button>
    </header>
    <div className="report-actions">
      <p className="sensitive-value">{money(income)} income · {money(expense)} expenses · {money(transfers)} moved</p>
      <button className="button" disabled={!transactions.length} onClick={() => downloadCsv("sensei-report-source.csv", transactions.map((row) => ({ ...row, amount_sen: asSen(row.amount_sen) })))}>Export source rows</button>
    </div>
    <DataTable table="transactions" rows={[...transactions].sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at)))} allRows={rows} catalog={catalog} onSelect={onSelect} />
  </Dialog>;
}
