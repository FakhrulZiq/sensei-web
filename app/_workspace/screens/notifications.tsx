"use client";

import { useState } from "react";
import { UiIcon } from "../../ui-icon";
import { dateLabel } from "../format";
import { FilterPanel, FilterSelect } from "../filter-controls";
import type { Row } from "../types";

export function NotificationsScreen({ rows, busy, onRead }: {
  rows: Row[];
  busy: boolean;
  onRead: (row: Row) => void;
}) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const visible = rows.filter((row) => !unreadOnly || !row.read_at)
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));

  return (
    <>
      <div className="page-head"><div><h1>Notifications</h1><p className="subtitle">Budget alerts, reminders and updates from SakuTera.</p></div></div>
      <div className="filter-bar">
        <FilterPanel><FilterSelect label="Show" value={unreadOnly ? "unread" : "all"} onChange={(value) => setUnreadOnly(value === "unread")} options={[
          { value: "all", label: "All notifications" }, { value: "unread", label: `Unread (${rows.filter((row) => !row.read_at).length})` },
        ]} /></FilterPanel>
      </div>
      <section className="card notification-list" aria-label="Inbox">
        {visible.length ? (
          <ul>
            {visible.map((row) => (
              <li key={String(row.id)}>
                <span className="inbox-icon"><UiIcon name="notifications" /></span>
                <div className="inbox-message">
                  <h2>{String(row.title || "SakuTera update")}</h2>
                  {Boolean(row.body) && <p>{String(row.body)}</p>}
                  {Boolean(row.created_at) && <small>{dateLabel(row.created_at)}</small>}
                </div>
                {!row.read_at && <button className="button" disabled={busy} onClick={() => onRead(row)}>Mark as read</button>}
              </li>
            ))}
          </ul>
        ) : <p className="empty">{unreadOnly ? "You’re all caught up." : "No notifications yet."}</p>}
      </section>
    </>
  );
}
