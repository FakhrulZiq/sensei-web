"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { UiIcon, type IconName } from "../ui-icon";
import { validDay } from "./analytics";

type CloseFilter = () => void;
type FilterOption<T extends string = string> = { value: T; label: string };

const monthFormatter = new Intl.DateTimeFormat("en-MY", { month: "short", year: "numeric", timeZone: "UTC" });

export const filterMonth = (month: string) => validDay(`${month}-01`) ? monthFormatter.format(new Date(`${month}-01T00:00:00Z`)) : month;
export const displayFilterLabel = (value: string) => value.replaceAll("_", " ").replace(/^./, (first) => first.toUpperCase());
export const filterOptions = <T extends string>(values: readonly T[]): FilterOption<T>[] =>
  values.map((value) => ({ value, label: displayFilterLabel(value) }));

function FilterPopover({ label, value, icon, active, requestOpen, children }: {
  label: string;
  value?: string;
  icon?: IconName;
  active?: boolean;
  requestOpen?: number;
  children: (close: CloseFilter) => ReactNode;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const handledRequest = useRef(0);

  const position = useCallback((opening = false) => {
    const menu = panel.current;
    const control = trigger.current;
    if (!menu || !control || (!opening && !menu.matches(":popover-open"))) return;
    const anchor = control.getBoundingClientRect();
    const viewport = window.visualViewport;
    const leftEdge = viewport?.offsetLeft ?? 0;
    const topEdge = viewport?.offsetTop ?? 0;
    const width = viewport?.width ?? document.documentElement.clientWidth;
    const height = viewport?.height ?? window.innerHeight;
    const gutter = 12;
    const gap = 6;
    const right = leftEdge + width;
    const bottom = topEdge + height;
    if (anchor.bottom <= topEdge || anchor.top >= bottom) {
      if (!opening) menu.hidePopover();
      return;
    }
    const menuWidth = Math.min(width - gutter * 2, 580);
    menu.style.width = `${menuWidth}px`;
    const below = bottom - anchor.bottom - gap - gutter;
    const above = anchor.top - topEdge - gap - gutter;
    const contentHeight = menu.scrollHeight + 2;
    const flip = contentHeight > below && above > below && below < 250;
    const maxHeight = Math.max(0, Math.min(640, flip ? above : below));
    menu.style.maxHeight = `${maxHeight}px`;
    menu.style.left = `${Math.max(leftEdge + gutter, Math.min(anchor.left, right - menuWidth - gutter))}px`;
    menu.style.top = `${flip ? anchor.top - gap - Math.min(contentHeight, maxHeight) : anchor.bottom + gap}px`;

  }, []);

  useEffect(() => {
    if (!requestOpen || handledRequest.current === requestOpen) return;
    handledRequest.current = requestOpen;
    if (!panel.current?.matches(":popover-open")) trigger.current?.click();
    else panel.current.querySelector<HTMLElement>("[data-filter-focus]")?.focus({ preventScroll: true });
  }, [requestOpen]);

  useEffect(() => {
    if (!open) return;
    const menu = panel.current;
    const frame = requestAnimationFrame(() => {
      if (!menu?.matches(":popover-open")) return;
      position();
      const focus = menu.querySelector<HTMLElement>("[data-filter-focus], .filter-panel-body input, .filter-panel-body select") ?? menu.querySelector<HTMLButtonElement>(".filter-close");
      focus?.focus({ preventScroll: true });
    });
    const viewport = window.visualViewport;
    const reposition = () => position();
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    viewport?.addEventListener("resize", reposition);
    viewport?.addEventListener("scroll", reposition);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      viewport?.removeEventListener("resize", reposition);
      viewport?.removeEventListener("scroll", reposition);
    };
  }, [open, position]);

  const close = () => {
    const menu = document.getElementById(id);
    if (menu?.matches(":popover-open")) menu.hidePopover();
    document.getElementById(`${id}-trigger`)?.focus({ preventScroll: true });
  };

  return <div className="filter-control">
    <button type="button" id={`${id}-trigger`} ref={trigger} className="filter-trigger" data-active={active || undefined} popoverTarget={id}
      aria-haspopup="dialog" aria-expanded={open} title={value ? `${label} · ${value}` : label}
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        if (!panel.current?.matches(":popover-open")) event.currentTarget.click();
        else panel.current.querySelector<HTMLElement>("[data-filter-focus]")?.focus();
      }}>
      {icon && <UiIcon name={icon} size={16} />}
      <span className="filter-trigger-text"><span>{label}</span>{value && <strong>{value}</strong>}</span>
      <UiIcon name="chevron-down" className="filter-chevron" size={14} />
    </button>
    <div id={id} ref={panel} role="dialog" popover="auto" className="filter-popover" aria-label={label}
      onBeforeToggle={(event) => {
        if (event.newState === "open") {
          const menu = event.currentTarget;
          menu.querySelectorAll("form").forEach((form) => form.reset());
          menu.querySelectorAll<HTMLInputElement>("input[type=date]").forEach((input) => input.setCustomValidity(""));
          menu.querySelectorAll("[autofocus]").forEach((element) => element.removeAttribute("autofocus"));
          const focus = menu.querySelector("[data-filter-focus], .filter-panel-body input, .filter-panel-body select") ?? menu.querySelector(".filter-close");
          focus?.setAttribute("autofocus", "");
          position(true);

        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          close();
        }
      }}
      onToggle={(event) => {
        const shown = event.newState === "open";
        setOpen(shown);
        if (shown) position();

      }}>
      <header className="filter-popover-head"><strong>{label}</strong>
        <button type="button" className="filter-close" aria-label={`Close ${label.toLowerCase()}`} onClick={close}><UiIcon name="close" size={16} /></button>
      </header>
      {children(close)}
    </div>
  </div>;
}

export function FilterPanel({ label = "Filters", count = 0, requestOpen, children }: {
  label?: string; count?: number; requestOpen?: number; children: ReactNode;
}) {
  return <FilterPopover label={label} value={count ? String(count) : undefined} active={count > 0} icon="sliders" requestOpen={requestOpen}>
    {(close) => <>
      <div className="filter-panel-body">{children}</div>
      <footer className="filter-panel-footer"><button type="button" className="button primary" onClick={(event) => {
        const form = event.currentTarget.closest(".filter-popover")?.querySelector<HTMLFormElement>("form[data-filter-dates]");
        if (form) {
          const dates = [...form.querySelectorAll<HTMLInputElement>("input[type=date]")];
          if (dates.some((input) => input.value !== input.defaultValue)) {
            form.requestSubmit();
            if (!form.checkValidity()) return;
          }
        }
        close();
      }}>Done</button></footer>
    </>}
  </FilterPopover>;
}

export function FilterSelect<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: FilterOption<T>[]; onChange: (value: T) => void;
}) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label><select id={id} value={value} onChange={(event) => onChange(event.target.value as T)}>
    {!options.some((option) => option.value === value) && <option value={value} disabled>Unavailable selection</option>}
    {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select></div>;
}

export function FilterSearch({ label, value, onChange }: {
  label: string; value: string; onChange: (value: string) => void;
}) {
  return <label className="field filter-search-field"><span>{label}</span>
    <input type="search" data-filter-focus value={value} onChange={(event) => onChange(event.target.value)} placeholder="Search…" />
  </label>;
}

export function FilterDate({ label, value, onChange, type = "date", min, max, optional = false }: {
  label: string; value: string; onChange: (value: string) => void; type?: "date" | "month"; min?: string; max?: string; optional?: boolean;
}) {
  return <label className="field"><span>{label}</span><input type={type} value={value} min={min} max={max} required={!optional}
    onChange={(event) => {
      const next = event.target.value;
      if (event.target.validity.valid && (validDay(type === "month" ? `${next}-01` : next) || (!next && optional))) onChange(next);
    }} />
  </label>;
}

export function FilterDateRange({ label = "Period", from, to, onChange, presets, optional = false }: {
  label?: string; from: string; to: string; onChange: (from: string, to: string) => void;
  presets?: { label: string; from: string; to: string }[]; optional?: boolean;
}) {
  return <fieldset className="filter-date-group" key={`${from}:${to}`}>
    <legend>{label}</legend>
    {presets && <div className="filter-presets" role="group" aria-label="Date presets">{presets.map((preset) => (
      <button key={preset.label} type="button" className="button" onClick={() => onChange(preset.from, preset.to)}>{preset.label}</button>
    ))}</div>}
    <form data-filter-dates onInput={(event) => {
      const end = event.currentTarget.elements.namedItem("to");
      if (end instanceof HTMLInputElement) end.setCustomValidity("");
    }} onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const fields = new FormData(form);
      const start = String(fields.get("from") ?? "");
      const end = String(fields.get("to") ?? "");
      if ((start && !validDay(start)) || (end && !validDay(end))) return;
      if (start && end && start > end) {
        const input = form.elements.namedItem("to");
        if (input instanceof HTMLInputElement) {
          input.setCustomValidity("Choose an end date on or after the start date.");
          input.reportValidity();
        }
        return;
      }
      onChange(start, end);
    }}>
      <div className="filter-date-fields">
        <label className="field">From<input name="from" type="date" defaultValue={from} required={!optional} /></label>
        <label className="field">Through<input name="to" type="date" defaultValue={to} required={!optional} /></label>
      </div>
      <div className="filter-actions">
        {optional && (from || to) && <button className="text-button" type="button" onClick={() => onChange("", "")}>Clear dates</button>}
        <button className="button" type="submit">Apply dates</button>
      </div>
    </form>
  </fieldset>;
}
