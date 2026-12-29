"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  onAuthStateChanged,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { deleteObject, ref } from "firebase/storage";
import { getBrowserAuth, getBrowserStorage } from "../lib/firebase";
import { api, ApiError } from "../lib/api";
import { startLink } from "../lib/link";
import { deleteAndPush, pullAll, saveAndPush } from "../lib/sync";
import { clearVault, getKey, getMeta, listRows } from "../lib/vault";
import { EMPTY_CATALOG, loadCatalog, type CatalogManifest } from "../lib/catalog";
import {
  TABLE_LABELS,
  TABLES,
  keyOf,
  type TableName,
} from "../lib/tables";

import { amount, nowIso } from "./_workspace/format";
import { accountBalance, addDays, budgetPayday, budgetWindow, currentCycle, filteredRows, todayKey, totals, validDay } from "./_workspace/analytics";
import { SpendingMapScreen } from "./_workspace/screens/spending-map";
import { CommitmentsReport, ForecastScreen } from "./_workspace/screens/forecast";
import { PlanningRecordsScreen } from "./_workspace/screens/planning-records";
import { ReportDrilldown } from "./_workspace/screens/report-drilldown";
import { defaults } from "./_workspace/defaults";
import { entityPath, groups, isEntityTable, isScreen, screenPath } from "./_workspace/navigation";
import { Dialog } from "./_workspace/dialog";
import { WorkspaceShell } from "./_workspace/workspace-shell";
import type { Row, Screen, Session } from "./_workspace/types";
import { SummaryScreen } from "./_workspace/screens/home";
import { LinkScreen } from "./_workspace/screens/link";
import { NotificationsScreen } from "./_workspace/screens/notifications";
import { TransactionDetail } from "./_workspace/screens/transaction-detail";
import { ReportsScreen } from "./_workspace/screens/reports";
import { WeeklyRecapScreen } from "./_workspace/screens/weekly-recap";
import { PreviewScreen } from "./_workspace/screens/preview";
import { PlanningDocumentScreen } from "./_workspace/screens/document";
import { BudgetsScreen } from "./_workspace/screens/budgets";
import { RecordsScreen } from "./_workspace/screens/records";
import { EntityDetailScreen } from "./_workspace/screens/entity-detail";
import { RecordEditor } from "./_workspace/screens/record-editor";
import { PreferencesScreen } from "./_workspace/screens/preferences";
import { ProfileScreen } from "./_workspace/screens/profile";
import { DevicesScreen } from "./_workspace/screens/devices";
import { showReceipt } from "./_workspace/receipt";

const MEMBERSHIP_REQUIRED = "Browser access requires SakuTera Plus. Renew in the mobile app, then reload this page.";

const EMPTY_ROWS: Row[] = [];
const browserLabel = () => {
  const agent = navigator.userAgent;
  const browser = agent.includes("Edg/")
    ? "Edge"
    : agent.includes("Firefox/")
      ? "Firefox"
      : agent.includes("Chrome/")
        ? "Chrome"
        : agent.includes("Safari/")
          ? "Safari"
          : "Browser";
  const system =
    (navigator as Navigator & { userAgentData?: { platform: string } })
      .userAgentData?.platform ||
    navigator.platform ||
    "computer";
  return `${browser} on ${system}`;
};

export default function Dashboard({ initialScreen = "summary", initialEntityId }: { initialScreen?: Screen; initialEntityId?: string }) {
  const [user, setUser] = useState<User | null>(null);
  const [key, setKey] = useState<{
    uid: string;
    kid: string;
    dek: Uint8Array;
    sessionId: string;
  } | null>(null);
  const [rows, setRows] = useState<Record<TableName, Row[]>>(
    {} as Record<TableName, Row[]>,
  );
  const [catalog, setCatalog] = useState<CatalogManifest>(EMPTY_CATALOG);
  const [screen, setScreenState] = useState<Screen>(initialScreen);
  const [entityId, setEntityId] = useState(initialEntityId);
  const [navigationId, setNavigationId] = useState(0);
  const setScreen = useCallback((next: Screen, query = "", nextEntityId?: string) => {
    setScreenState(next);
    const isDetail = nextEntityId !== undefined && isEntityTable(next);
    setEntityId(isDetail ? nextEntityId : undefined);
    setError("");
    setSearch("");
    setSearchRequest(0);
    setSelectedTransaction(null);
    setDrilldown(null);
    const path = isDetail ? entityPath(next, nextEntityId, query) : screenPath(next) + (query ? `?${query}` : "");
    if (window.location.pathname + window.location.search !== path) {
      window.history.pushState(null, "", path);
      setNavigationId((id) => id + 1);
      window.scrollTo(0, 0);
      document.getElementById("main-content")?.focus({ preventScroll: true });
    }
  }, []);
  useEffect(() => {
    const onPopState = () => {
      const [slug, id, extra] = window.location.pathname.slice(1).replace(/\/$/, "").split("/");
      setSearch("");
      setError("");
      setSelectedTransaction(null);
      setDrilldown(null);
      setSearchRequest(0);
      setScreenState(isScreen(slug) ? slug : "summary");
      let detailId: string | undefined;
      if (isEntityTable(slug) && id && !extra) {
        try { detailId = decodeURIComponent(id); } catch { /* Invalid URL segment. */ }
      }
      setEntityId(detailId);
      setNavigationId((id) => id + 1);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [qr, setQr] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [linkMessage, setLinkMessage] = useState("");
  const [search, setSearch] = useState("");
  const [searchRequest, setSearchRequest] = useState(0);
  const searchSequence = useRef(0);
  const [selectedTransaction, setSelectedTransaction] = useState<Row | null>(null);
  const [drilldown, setDrilldown] = useState<{ title: string; transactions: Row[] } | null>(null);
  const [syncStatus, setSyncStatus] = useState<{ lastSyncAt?: string; unreadable?: number }>({});
  const inspectRows = (title: string, transactions: Row[]) => setDrilldown({ title, transactions });
  const [month, setMonth] = useState("");
  const [today, setToday] = useState("2000-01-01");
  const monthManuallySelected = useRef(false);
  const [darkMode, setDarkMode] = useState(false);
  const [privacyMode, setPrivacyMode] = useState(false);
  const [appearanceLoaded, setAppearanceLoaded] = useState(false);
  const [editing, setEditing] = useState<{
    table: TableName;
    row: Row;
    original?: Row;
  } | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [profile, setProfile] = useState<{
    displayName: string;
    photoUrl: string;
  }>({ displayName: "", photoUrl: "" });
  const [receiptUrl, setReceiptUrl] = useState("");
  const closeReceipt = () => {
    URL.revokeObjectURL(receiptUrl);
    setReceiptUrl("");
  };
  const linkAttempt = useRef(0);

  const [linkNow, setLinkNow] = useState(0);
  const loadSessions = useCallback(async () => {
    try {
      setSessions(await api<Session[]>("/key-links/sessions"));
    } catch (e) {
      setSessions([]);
      setError(
        e instanceof Error ? e.message : "Could not load linked browsers.",
      );
    }
  }, []);

  const refreshRows = useCallback(async (uid: string) => {
    const next = {} as Record<TableName, Row[]>;
    const [meta, cached] = await Promise.all([getMeta(uid), Promise.all(TABLES.map((table) => listRows(uid, table)))]);
    setSyncStatus({
      lastSyncAt: typeof meta?.lastSyncAt === "string" ? meta.lastSyncAt : undefined,
      unreadable: typeof meta?.unreadable === "number" ? meta.unreadable : undefined,
    });
    TABLES.forEach((table, index) => { next[table] = cached[index]; });
    setRows(next);
  }, []);

  useEffect(() => {
    try {
      return onAuthStateChanged(getBrowserAuth(), async (current) => {
        setUser(current);
        setKey(null);
        setError("");
        if (!current) {
          setRows({} as Record<TableName, Row[]>);
          setLoading(false);
          return;
        }
        setLoading(true);
        try {
          const stored = await getKey(current.uid);
          if (!stored) {
            setKey(null);
            setLoading(false);
            return;
          }
          await api("/subscriptions/browser");
          await pullAll(current.uid, stored.kid, stored.dek);
          await refreshRows(current.uid);
          if (getBrowserAuth().currentUser?.uid !== current.uid) return;
          setKey(stored);
          setProfile({
            displayName: current.displayName ?? "",
            photoUrl: current.photoURL ?? "",
          });
        } catch (e) {
          const message = e instanceof ApiError && e.status === 403
            ? MEMBERSHIP_REQUIRED
            : e instanceof Error
              ? e.message
              : "Could not load the encrypted account.";
          setError(message);
          if (e instanceof ApiError && e.status === 401) {
            await clearVault(current.uid);
            await signOut(getBrowserAuth());
          }
        } finally {
          setLoading(false);
        }
      });
    } catch (cause) {
      const frame = requestAnimationFrame(() => {
        setError(cause instanceof Error ? cause.message : "Could not start browser sign-in.");
        setLoading(false);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [refreshRows]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 2800);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    let active = true;
    void loadCatalog().then((manifest) => {
      if (active && Array.isArray(manifest?.banks) && Array.isArray(manifest?.brands)) setCatalog(manifest);
    }).catch(() => {
      // Names and monograms remain usable when the public catalog is offline.
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setToday(todayKey());
      setDarkMode(localStorage.getItem("sensei.web.darkMode") === "true");
      setPrivacyMode(localStorage.getItem("sensei.web.privacyMode") === "true");
      setAppearanceLoaded(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (!appearanceLoaded) return;
    document.documentElement.dataset.theme = darkMode ? "dark" : "light";
    localStorage.setItem("sensei.web.darkMode", String(darkMode));
  }, [darkMode, appearanceLoaded]);
  useEffect(() => {
    if (!appearanceLoaded) return;
    localStorage.setItem("sensei.web.privacyMode", String(privacyMode));
  }, [privacyMode, appearanceLoaded]);
  useEffect(() => {
    if (!qr) return;
    const timer = window.setInterval(() => setLinkNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [qr]);
  useEffect(() => {
    if (!user || !key) return;
    let active = true;
    const checkAccess = async () => {
      try {
        await api("/subscriptions/browser");
      } catch (error) {
        if (active && error instanceof ApiError && error.status === 403) {
          setKey(null);
          setRows({} as Record<TableName, Row[]>);
          setError(MEMBERSHIP_REQUIRED);
        }
      }
    };
    const timer = window.setInterval(() => {
      void checkAccess();
    }, 30_000);
    window.addEventListener("focus", checkAccess);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", checkAccess);
    };
  }, [user, key]);

  const selectedTable = screen !== "notifications" && TABLES.includes(screen as TableName)
    ? (screen as TableName)
    : null;
  const paydayDay = budgetPayday(rows.settings);
  const activeMonth = monthManuallySelected.current && month ? month : currentCycle(today, paydayDay);
  const activeWindow = useMemo(() => budgetWindow(activeMonth, paydayDay), [activeMonth, paydayDay]);
  const selectMonth = (value: string) => {
    if (!validDay(`${value}-01`)) return;
    monthManuallySelected.current = true;
    setMonth(value);
  };
  const monthRows = useMemo(() => filteredRows(rows.transactions ?? EMPTY_ROWS, activeWindow), [rows.transactions, activeWindow]);
  const { expense: spent, income } = totals(monthRows);
  const accountBalances = useMemo(() => (rows.accounts ?? []).map<Row>((account) => ({
    ...account, balance: accountBalance(account, rows.transactions ?? EMPTY_ROWS, addDays(today, 1)),
  })).sort((a, b) => amount(b.balance) - amount(a.balance)), [rows.accounts, rows.transactions, today]);
  const recent = useMemo(
    () =>
      [...(rows.transactions ?? [])]
        .sort((a, b) =>
          String(b.occurred_at).localeCompare(String(a.occurred_at)),
        )
        .slice(0, 8),
    [rows.transactions],
  );
  const linkBrowser = useCallback(async () => {
    const attempt = ++linkAttempt.current;
    setError("");
    setQr("");
    setExpiresAt("");
    setLinkMessage("Preparing a secure link…");
    try {
      const result = await startLink(
        browserLabel(),
        (_text, image, expiry) => {
          if (linkAttempt.current !== attempt) return;
          setQr(image);
          setExpiresAt(expiry);
          setLinkNow(Date.now());
          setLinkMessage("Scan this code with SakuTera on your phone.");
        },
        (message) => { if (linkAttempt.current === attempt) setLinkMessage(message); },
        () => linkAttempt.current !== attempt,
      );
      if (linkAttempt.current !== attempt) return;
      if (result === "expired") {
        setLinkMessage("expired");
        return;
      }
      if (result === "missing") {
        setLinkMessage("missing");
        return;
      }
      if (result === "linked") {
        const current = getBrowserAuth().currentUser;
        const stored = current ? await getKey(current.uid) : null;
        if (current && stored) {
          setUser(current);
          setLoading(true);
          await api("/subscriptions/browser");
          await pullAll(current.uid, stored.kid, stored.dek);
          await refreshRows(current.uid);
          if (linkAttempt.current !== attempt || getBrowserAuth().currentUser?.uid !== current.uid) return;
          setKey(stored);
          setLoading(false);
        }
        setQr("");
        setLinkMessage("");
        setToast("Browser linked");
      }
    } catch (e) {
      if (linkAttempt.current !== attempt) return;
      setLoading(false);
      setLinkMessage("");
      setError(
        e instanceof ApiError && e.status === 403 ? MEMBERSHIP_REQUIRED
          : e instanceof Error ? e.message : "Could not link this browser.",
      );
    }
  }, [refreshRows]);
  const cancelQr = () => {
    linkAttempt.current += 1;
    setQr("");
    setError("");
    setExpiresAt("");
    setLinkMessage("");
  };
  const expiredQr = Boolean(
    qr &&
      expiresAt &&
      (linkMessage === "expired" ||
        (linkNow > 0 && linkNow >= Date.parse(expiresAt))),
  );
  const refreshableQr = expiredQr || linkMessage === "missing" || Boolean(qr && error);
  const secondsLeft = expiresAt
    ? Math.max(0, Math.ceil((Date.parse(expiresAt) - linkNow) / 1000))
    : 0;
  const refreshQr = () => {
    cancelQr();
    void linkBrowser();
  };
  const refreshEverything = async () => {
    if (!key) return;
    setBusy(true);
    setError("");
    try {
      await pullAll(key.uid, key.kid, key.dek);
      await refreshRows(key.uid);
      setToast("Your data is up to date");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sync failed.");
    } finally {
      setBusy(false);
    }
  };
  const signOutBrowser = async () => {
    setError("");
    try {
      if (key) await clearVault(key.uid);
      await signOut(getBrowserAuth());
      setKey(null);
      setRows({} as Record<TableName, Row[]>);
      setEditing(null);
      setSelectedTransaction(null);
      closeReceipt();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out.");
    }
  };
  const saveRow = async (table: TableName, row: Row, original?: Row) => {
    if (!key) return false;
    setBusy(true);
    setError("");
    try {
      if (table === "settings") {
        if (!String(row.key ?? "").trim())
          throw new Error("Enter a preference key.");
        if (typeof row.value === "string") JSON.parse(row.value);
      }
      if (table === "transactions") row = { ...row, updated_at: nowIso() };
      if (original && keyOf(table, original) !== keyOf(table, row))
        await deleteAndPush(key.uid, key.kid, key.dek, table, original);
      await saveAndPush(key.uid, key.kid, key.dek, table, row);
      await refreshRows(key.uid);
      setEditing(null);
      setToast("Saved and synced");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this record.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const deleteRow = async (table: TableName, row: Row) => {
    if (
      !key ||
      !window.confirm(
        `Delete this ${TABLE_LABELS[table].toLowerCase()} record?`,
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const current = rows;
      const remove = async (childTable: TableName, child: Row) => {
        if (childTable === "receipts" && child.file_ref) {
          try {
            await deleteObject(
              ref(getBrowserStorage(), String(child.file_ref)),
            );
          } catch {
            /* The encrypted object may already have been removed. */
          }
        }
        await deleteAndPush(key.uid, key.kid, key.dek, childTable, child);
      };
      const update = async (childTable: TableName, child: Row, patch: Row) =>
        saveAndPush(key.uid, key.kid, key.dek, childTable, {
          ...child,
          ...patch,
        });
      if (table === "accounts") {
        const referenced =
          (current.transactions ?? []).some(
            (item) =>
              item.account_id === row.id || item.to_account_id === row.id,
          ) ||
          (current.commitments ?? []).some(
            (item) => item.account_id === row.id,
          ) ||
          (current.pots ?? []).some(
            (item) => item.linked_account_id === row.id,
          );
        if (referenced)
          throw new Error(
            "Reassign this account’s transactions, commitments, and pots before deleting it.",
          );
      }
      if (table === "transactions") {
        for (const receipt of (current.receipts ?? []).filter(
          (item) => item.transaction_id === row.id,
        ))
          await remove("receipts", receipt);
        for (const payment of (current.commitment_payments ?? []).filter(
          (item) => item.transaction_id === row.id,
        ))
          await update("commitment_payments", payment, {
            transaction_id: null,
          });
      }
      if (table === "commitments")
        for (const child of (current.commitment_payments ?? []).filter(
          (item) => item.commitment_id === row.id,
        ))
          await remove("commitment_payments", child);
      if (table === "pots")
        for (const child of (current.pot_updates ?? []).filter(
          (item) => item.pot_id === row.id,
        ))
          await remove("pot_updates", child);
      if (table === "merchants") {
        for (const child of (current.merchant_printed_names ?? []).filter(
          (item) => item.merchant_id === row.id,
        ))
          await remove("merchant_printed_names", child);
        for (const child of (current.transactions ?? []).filter(
          (item) => item.merchant_id === row.id,
        ))
          await update("transactions", child, { merchant_id: null });
      }
      if (table === "categories") {
        for (const child of (current.transactions ?? []).filter(
          (item) => item.category_id === row.id,
        ))
          await update("transactions", child, { category_id: null });
        for (const child of (current.commitments ?? []).filter(
          (item) => item.category_id === row.id,
        ))
          await update("commitments", child, { category_id: null });
        for (const child of (current.merchants ?? []).filter(
          (item) => item.default_category_id === row.id,
        ))
          await update("merchants", child, { default_category_id: null });
      }
      await remove(table, row);
      await refreshRows(key.uid);
      setToast("Record deleted");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not delete this record.",
      );
    } finally {
      setBusy(false);
    }
  };

  const addRecord = (table: TableName) => {
    setError("");
    if (table === "settings") {
      const existing = rows.settings?.find((row) => row.key === "monthlyBudgetSen");
      setEditing({ table, row: { ...(existing ?? { key: "monthlyBudgetSen", value: "0" }) }, original: existing });
      return;
    }
    const row = defaults(table);
    if (table === "transactions") {
      const account = accountBalances.find((item) => Number(item.is_main)) ?? accountBalances[0];
      row.account_id = account?.id ?? "";
    }
    setEditing({ table, row });
  };

  if (!user || !key) return <LinkScreen loading={loading} error={error} qr={qr} linkMessage={linkMessage} refreshableQr={refreshableQr} expiredQr={expiredQr} secondsLeft={secondsLeft} refreshQr={error === MEMBERSHIP_REQUIRED ? () => window.location.reload() : refreshQr} cancelQr={cancelQr} />;

  if (loading)
    return (
      <div className="loading-screen">
        <div className="brand">
          <Image className="brand-mark" src="/sakutera-mark.svg" alt="" width={32} height={32} unoptimized /> SakuTera
        </div>
        <p>Unlocking your private dashboard…</p>
      </div>
    );

  const openReportReceipt = async (row: Row) => {
    try { await showReceipt(row, key.uid, key.dek, setReceiptUrl); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open receipt."); }
  };
  const pageName = groups.flatMap((group) => group.items).find((item) => item.id === screen)?.label ?? (selectedTable ? TABLE_LABELS[selectedTable] : screen === "notifications" ? "Notifications" : screen === "profile" ? "Profile" : screen === "ai-budget" ? "AI budget" : screen === "plans" ? "Plans" : "Home");
  return (
    <>
      <WorkspaceShell
        screen={screen}
        pageName={pageName}
        userName={user.displayName || ""}
        userEmail={user.email || ""}
        privacyMode={privacyMode}
        darkMode={darkMode}
        busy={busy}
        unread={(rows.notifications ?? []).filter((row) => !row.read_at).length}
        onNavigate={setScreen}
        onSync={refreshEverything}
        onSignOut={signOutBrowser}
        onTheme={() => setDarkMode((value) => !value)}
        onAddTransaction={() => addRecord("transactions")}
        onSearch={() => { setScreen("transactions"); setSearchRequest(++searchSequence.current); }}
      >
          {error && <div className="inline-error" role="alert">{error}</div>}
          {screen === "summary" && (
            <SummaryScreen
              catalog={catalog}
              spent={spent}
              income={income}
              accounts={accountBalances}
              recent={recent.slice(0, 6)}
              rows={rows}
              range={activeWindow}
              userName={user.displayName || ""}
              privacyMode={privacyMode}
              onPrivacy={() => setPrivacyMode((value) => !value)}
              onNavigate={setScreen}
              onAdd={addRecord}
              onTransaction={setSelectedTransaction}
              onInspect={inspectRows}
              onPot={(row) => setEditing({ table: "pots", row, original: row })}
            />
          )}
          {syncStatus.unreadable ? <p role="status" className="banner">{syncStatus.unreadable} records could not be read during sync. Totals may be incomplete.</p> : null}
          {screen === "reports" && <ReportsScreen key={navigationId}
            catalog={catalog} range={activeWindow} rows={rows} onNavigate={setScreen} privacyMode={privacyMode}
            onInspect={inspectRows} onReceipt={openReportReceipt} onSave={(row) => saveRow("settings", row)} busy={busy} syncAt={syncStatus.lastSyncAt}
          />}
          {screen === "map" && <SpendingMapScreen key={navigationId} rows={rows} range={activeWindow} catalog={catalog} darkMode={darkMode} privacyMode={privacyMode} onTransaction={setSelectedTransaction} />}
          {screen === "planning-records" && <PlanningRecordsScreen rows={rows} busy={busy} onSave={(row) => saveRow("settings", row)} onTransaction={setSelectedTransaction} />}
          {screen === "forecast" && <ForecastScreen rows={rows} onTransaction={setSelectedTransaction} />}
          {screen === "commitments" && <CommitmentsReport rows={rows} range={activeWindow} onTransaction={setSelectedTransaction} onAdd={() => addRecord("commitments")} onNavigate={setScreen} />}
          {screen === "weekly-recap" && <WeeklyRecapScreen rows={rows} catalog={catalog} privacyMode={privacyMode} onInspect={inspectRows} onTransaction={setSelectedTransaction} />}
          {screen === "ai-budget" && <PreviewScreen kind="ai" onNavigate={setScreen} />}
          {screen === "plans" && <PreviewScreen kind="plans" onNavigate={setScreen} />}
          {screen === "tax" && <PlanningDocumentScreen key="tax" kind="tax" settings={rows.settings ?? []} onSave={(row) => saveRow("settings", row)} busy={busy} />}
          {screen === "will" && <PlanningDocumentScreen key="will" kind="will" settings={rows.settings ?? []} onSave={(row) => saveRow("settings", row)} busy={busy} />}
          {screen === "notifications" && <NotificationsScreen rows={rows.notifications ?? []} busy={busy} onRead={(row) => void saveRow("notifications", { ...row, read_at: nowIso() }, row)} />}
          {(screen === "budgets" || screen === "plan") && <BudgetsScreen
            month={activeMonth} setMonth={selectMonth} rows={rows} onAdd={() => addRecord("settings")}
            onEdit={(table, row) => setEditing({ table, row: { ...row }, original: row.__recordId ? row : undefined })}
            onInspect={inspectRows} onSave={(row) => saveRow("settings", row)} busy={busy}
          />}
          {isEntityTable(screen) && entityId !== undefined && <EntityDetailScreen
            key={`${screen}:${entityId}:${navigationId}`} table={screen} entityId={entityId} rows={rows} range={activeWindow}
            catalog={catalog} darkMode={darkMode} privacyMode={privacyMode} onBack={(query) => setScreen(screen, query)}
            onTransaction={setSelectedTransaction} />}
          {selectedTable && entityId === undefined && (
            <RecordsScreen
              key={`${selectedTable}:${navigationId}`}
              searchRequest={selectedTable === "transactions" ? searchRequest : 0}
              catalog={catalog}
              table={selectedTable}
              uid={user.uid}
              rows={rows[selectedTable] ?? []}
              allRows={selectedTable === "accounts" ? { ...rows, accounts: accountBalances } : rows}
              range={activeWindow}
              query={search}
              setQuery={setSearch}
              onAdd={() => selectedTable === "settings"
                ? setEditing({ table: "settings", row: defaults("settings") })
                : addRecord(selectedTable)}
              onEdit={(row) =>
                setEditing({
                  table: selectedTable,
                  row: { ...row },
                  original: row,
                })
              }
              onDelete={(row) => deleteRow(selectedTable, row)}
              onReceipt={openReportReceipt}
              onOpenTransactions={(query) => setScreen("transactions", query)}
              onOpenEntity={(id, query) => setScreen(selectedTable, query, id)}
              onMap={(row) => setScreen("map", new URLSearchParams({ transaction: String(row.id) }).toString())}
            />
          )}
          {screen === "preferences" && (
            <PreferencesScreen
              rows={rows.settings ?? []}
              onEdit={(row) =>
                setEditing({
                  table: "settings",
                  row: { ...row },
                  original: row,
                })
              }
              onAdd={() =>
                setEditing({ table: "settings", row: defaults("settings") })
              }
              onNavigate={setScreen}
            />
          )}
          {screen === "profile" && (
            <ProfileScreen
              user={user}
              value={profile}
              setValue={setProfile}
              onSave={async () => {
                setBusy(true);
                setError("");
                try {
                  await updateProfile(user, {
                    displayName: profile.displayName || null,
                    photoURL: profile.photoUrl || null,
                  });
                  await api("/users/me", {
                    displayName: profile.displayName || undefined,
                    photoUrl: profile.photoUrl || undefined,
                  });
                  const previous = (rows.settings ?? []).find(
                    (row) => row.key === "displayName",
                  );
                  await saveAndPush(user.uid, key.kid, key.dek, "settings", {
                    ...(previous ?? {}),
                    key: "displayName",
                    value: JSON.stringify(profile.displayName || null),
                  });
                  await refreshRows(user.uid);
                  setToast("Profile updated");
                } catch (e) {
                  setError(
                    e instanceof Error
                      ? e.message
                      : "Could not update profile.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
              darkMode={darkMode}
              privacyMode={privacyMode}
              busy={busy}
              onTheme={() => setDarkMode((value) => !value)}
              onPrivacy={() => setPrivacyMode((value) => !value)}
              onNavigate={setScreen}
              onDelete={async () => {
                if (
                  !window.confirm(
                    "Delete your SakuTera cloud account data? This removes encrypted sync records, key envelopes, linked browsers, and kept receipts. Data on your phone remains.",
                  )
                )
                  return;
                setBusy(true);
                try {
                  await api("/users/me", {}, "DELETE");
                  await clearVault(user.uid);
                  await signOut(getBrowserAuth());
                } catch (e) {
                  setError(
                    e instanceof Error
                      ? e.message
                      : "Could not delete cloud data.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            />
          )}
          {screen === "devices" && (
            <DevicesScreen
              sessions={sessions}
              loadSessions={loadSessions}
              onRevoke={async (session) => {
                if (!window.confirm(`Sign out ${session.label}?`)) return;
                try {
                  const claims = (await user.getIdTokenResult()).claims;
                  await api(`/key-links/sessions/${encodeURIComponent(session.id)}`, {}, "DELETE");
                  setSessions((items) => items.filter((item) => item.id !== session.id));
                  if (claims.webSessionId === session.id) await signOutBrowser();
                  else setToast("Browser session revoked");
                } catch (cause) {
                  setError(cause instanceof Error ? cause.message : "Could not revoke browser access.");
                }
              }}
            />
          )}
          {drilldown && <ReportDrilldown title={drilldown.title} transactions={drilldown.transactions} rows={rows} catalog={catalog}
            onClose={() => setDrilldown(null)} onSelect={(row) => { setDrilldown(null); setSelectedTransaction(rows.transactions?.find((transaction) => transaction.id === row.__sourceId) ?? row); }}
          />}
          {selectedTransaction && (
            <TransactionDetail
              row={selectedTransaction}
              accounts={rows.accounts ?? []}
              categories={rows.categories ?? []}
              merchants={rows.merchants ?? []}
              catalog={catalog}
              onClose={() => setSelectedTransaction(null)}
              onMap={() => setScreen("map", new URLSearchParams({ transaction: String(selectedTransaction.id) }).toString())}
              onEdit={() => {
                setEditing({ table: "transactions", row: selectedTransaction, original: selectedTransaction });
                setSelectedTransaction(null);
              }}
              onDelete={() => { setSelectedTransaction(null); void deleteRow("transactions", selectedTransaction); }}
            />
          )}
          {selectedTable === "receipts" && (
            <p className="subtitle" style={{ marginTop: 15 }}>
              Kept receipt images are encrypted in cloud storage. Use View to
              decrypt them in this browser. New receipt capture and upload are
              available in the phone app.
            </p>
          )}
      </WorkspaceShell>
      {editing && (
        <RecordEditor
          key={editing.table}
          catalog={catalog}
          table={editing.table}
          initial={editing.row}
          rows={rows}
          onClose={() => setEditing(null)}
          onAddAccount={() => addRecord("accounts")}
          onSave={(row) => saveRow(editing.table, row, editing.original)}
          busy={busy}
          saveError={error}
        />
      )}
      {receiptUrl && <Dialog className="receipt-modal" label="Receipt preview" onClose={closeReceipt}>
        <button className="button" onClick={closeReceipt}>Close</button>
        <Image src={receiptUrl} alt="Decrypted receipt" width={900} height={900} unoptimized />
      </Dialog>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
