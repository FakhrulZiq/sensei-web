import type { ReactNode } from "react";
import { UiIcon, type IconName } from "../ui-icon";

export function PlanningHeading({ title, icon, detail, children }: {
  title: string;
  icon: IconName;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return <header className="page-head planning-heading">
    <div className="planning-heading-label">
      <span className="planning-icon"><UiIcon name={icon} size={20} /></span>
      <div><h1>{title}</h1>{detail && <p className="subtitle">{detail}</p>}</div>
    </div>
    {children && <div className="page-actions">{children}</div>}
  </header>;
}

export function PlanningMetric({ label, value, detail, icon, sensitive = true }: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  icon: IconName;
  sensitive?: boolean;
}) {
  const className = sensitive ? "planning-metric-value sensitive-value" : "planning-metric-value";
  return <section className="card planning-metric">
    <h2><span className="planning-icon"><UiIcon name={icon} size={16} /></span>{label}</h2>
    <strong className={className}>{value}</strong>
    {detail && <div className="planning-metric-detail">{detail}</div>}
  </section>;
}

export function PlanningProgress({ label, amount, target, over, sensitive = true }: { label: string; amount: number; target: number; over?: boolean; sensitive?: boolean }) {
  return <progress className={`planning-progress${over ? " over" : ""}`} aria-label={label} data-financial={sensitive || undefined} max={target} value={Math.min(target, Math.max(0, amount))} />;
}


export function PaymentStatus({ status }: { status: string }) {
  const tone = status === "paid" ? "positive" : status === "overdue" ? "danger" : status === "due" ? "warning" : undefined;
  const label = status.replaceAll("_", " ").replace(/^./, (first) => first.toUpperCase());
  return <span className="planning-status" data-tone={tone}>{label}</span>;
}
