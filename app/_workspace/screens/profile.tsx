"use client";

import type { User } from "firebase/auth";
import { UiIcon, type IconName } from "../../ui-icon";
import { ScreenLink } from "../workspace-shell";
import type { Screen } from "../types";

const profileSections: { screen: Screen; label: string; icon: IconName }[] = [
  { screen: "preferences", label: "Settings", icon: "preferences" },
  { screen: "accounts", label: "Accounts", icon: "accounts" },
  { screen: "categories", label: "Categories", icon: "categories" },
  { screen: "merchants", label: "Merchants", icon: "merchants" },
  { screen: "devices", label: "Linked browsers", icon: "devices" },
];

export function ProfileScreen({
  user, value, setValue, onSave, onDelete, darkMode, privacyMode, busy, onTheme, onPrivacy, onNavigate,
}: {
  user: User;
  value: { displayName: string; photoUrl: string };
  setValue: (value: { displayName: string; photoUrl: string }) => void;
  onSave: () => void;
  onDelete: () => void;
  darkMode: boolean;
  privacyMode: boolean;
  busy: boolean;
  onTheme: () => void;
  onPrivacy: () => void;
  onNavigate: (screen: Screen) => void;
}) {
  return (
    <div className="profile-page">
      <div className="page-head"><h1>Profile</h1></div>
      <div className="profile-grid">
        <section className="card">
          <div className="profile-header">
            <div className="avatar" aria-hidden="true">{(user.displayName || user.email || "S").slice(0, 2).toUpperCase()}</div>
            <div><h2 className="card-title">{user.displayName || "Your profile"}</h2><p className="card-description">{user.email}</p></div>
          </div>
          <form onSubmit={(event) => { event.preventDefault(); onSave(); }}>
            <div className="profile-fields">
              <div className="field">
                <label htmlFor="display-name">Display name</label>
                <input id="display-name" value={value.displayName} onChange={(event) => setValue({ ...value, displayName: event.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="photo-url">Profile photo URL</label>
                <input id="photo-url" type="url" value={value.photoUrl} onChange={(event) => setValue({ ...value, photoUrl: event.target.value })} />
              </div>
            </div>
            <div className="modal-actions"><button className="button primary" disabled={busy}>{busy ? "Working…" : "Save profile"}</button></div>
          </form>
        </section>
        <section className="card profile-controls">
          <h2 className="card-title">Preferences</h2>
          <button className="profile-row" onClick={onTheme} aria-pressed={darkMode}><UiIcon name="moon" /><span>Dark theme</span><span className="switch-state">{darkMode ? "On" : "Off"}</span></button>
          <button className="profile-row" onClick={onPrivacy} aria-pressed={privacyMode}><UiIcon name={privacyMode ? "eye-off" : "eye"} /><span>Hide balances</span><span className="switch-state">{privacyMode ? "On" : "Off"}</span></button>
          {profileSections.map((item) => (
            <ScreenLink key={item.screen} className="profile-row" screen={item.screen} onNavigate={onNavigate}><UiIcon name={item.icon} /><span>{item.label}</span><UiIcon name="chevron" size={16} /></ScreenLink>
          ))}
        </section>
        <section className="card profile-danger">
          <h2 className="card-title">Delete cloud data</h2>
          <p className="card-description">Permanently removes encrypted sync records, recovery keys, kept receipts and linked browsers from SakuTera cloud storage.</p>
          <button className="button danger" disabled={busy} onClick={onDelete}>Delete cloud account data</button>
        </section>
      </div>
    </div>
  );
}
