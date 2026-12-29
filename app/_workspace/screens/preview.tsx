"use client";
import { UiIcon } from "../../ui-icon";
import type { Screen } from "../types";

export function PreviewScreen({ kind, onNavigate }: { kind: "ai" | "plans"; onNavigate: (value: Screen) => void }) {
  const ai = kind === "ai";
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{ai ? "BUDGET PLANNING" : "SENSEI PLUS"}</div>
          <h1>{ai ? "Create a budget with AI" : "Manage SakuTera Plus"}</h1>
          <div className="subtitle">{ai ? "A preview of guided budget creation." : "Manage billing in the SakuTera mobile app."}</div>
        </div>
      </div>
      <section className="card feature-preview">
        <div className="preview-mark"><UiIcon name={ai ? "ai" : "plans"} size={26} /></div>
        <div>
          <div className="card-title">{ai ? "AI budgets are coming later" : "Open Profile → SakuTera Plus"}</div>
          <p className="subtitle">{ai ? "Budget generation needs a future backend AI integration. You can set a monthly budget and category limits now." : "SakuTera Plus includes unlimited automatic captures, receipt scanning, browser access, and encrypted cloud sync."}</p>
          <button className="button primary" onClick={() => onNavigate(ai ? "budgets" : "summary")}>{ai ? "Set a budget manually" : "Back to home"}</button>
        </div>
      </section>
    </>
  );
}
