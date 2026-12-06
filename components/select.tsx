"use client";

import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icon";
import { filterGroups } from "./select-filter";
import { navigationBottom, selectPosition, triggerInLayoutViewport } from "./select-position";
import { isTouchTap } from "./select-touch";

/** `pinned` options stay visible while the user types a search (e.g. "New category"). */
type Option = { value: string; label: string; disabled?: boolean; pinned?: boolean };
/** Lists this long or longer become a type-to-search input; short ones stay a plain picker (no keyboard pop-up on phones). */
const SEARCHABLE_FROM = 7;
export type SelectGroup = { label: string; options: Option[] };
type Props = {
  id: string;
  disabled?: boolean;
  required?: boolean;
  "aria-label"?: string;
  "aria-describedby"?: string;
} & ({ options: Option[]; groups?: never } | { groups: SelectGroup[]; options?: never }) & (
  { value: string; onChange: (value: string) => void; name?: never; defaultValue?: never }
  | { name: string; defaultValue?: string; value?: never; onChange?: never }
);

/** Combobox. Focus stays on the labelled trigger while its active option changes; long lists let the user type to filter. */
export function Select(props: Props) {
  const popupId = useId();
  const trigger = useRef<HTMLButtonElement | HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const search = useRef({ text: "", time: 0 });
  // On touch screens a tap on the popup blurs the trigger before the click arrives; ignore that blur while a press is in progress.
  const pressing = useRef(false);
  const touch = useRef<{ id: number; scrolled: boolean } | null>(null);
  const touchClick = useRef(false);
  const releaseSoon = () => { setTimeout(() => { pressing.current = false; }, 500); };
  const blur = () => { if (!pressing.current) { setOpen(false); setText(null); } };
  const groups = props.groups ?? [{ label: "", options: props.options }];
  const options = groups.flatMap((group) => group.options);
  const searchable = options.length >= SEARCHABLE_FROM;
  // Text typed into the search box; null shows the selected label instead.
  const [text, setText] = useState<string | null>(null);
  const shown = text === null ? groups : filterGroups(groups, text);
  const visible = shown.flatMap((group) => group.options);
  const initial = props.defaultValue ?? options[0]?.value ?? "";
  const [stored, setStored] = useState(initial);
  // Like a native select, an uncontrolled field falls back when its selected option is removed.
  const value = props.value ?? (options.some((option) => option.value === stored) ? stored : options[0]?.value ?? "");
  const selected = options.findIndex((option) => option.value === value);
  const [active, setActive] = useState(0);
  const activeIndex = Math.min(active, Math.max(0, visible.length - 1));
  const [open, setOpen] = useState(false);
  const [modal, setModal] = useState<HTMLDialogElement | null>(null);
  const [popupLabel, setPopupLabel] = useState<string>();
  const [position, setPosition] = useState<CSSProperties>({});
  const expanded = open && !props.disabled && options.length > 0;

  function place() {
    const rect = trigger.current!.getBoundingClientRect();
    const viewport = window.visualViewport;
    const top = (viewport?.offsetTop ?? 0) + 12;
    let bottom = (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight) - 12;
    if (!trigger.current?.closest("dialog[open]")) {
      const bars = Array.from(document.querySelectorAll<HTMLElement>(".navigation"), (bar) => {
        const style = getComputedStyle(bar);
        return { fixed: style.position === "fixed", visible: bar.getClientRects().length > 0 && style.visibility === "visible", top: bar.getBoundingClientRect().top };
      });
      bottom = navigationBottom(bottom, bars);
    }
    setPosition(selectPosition(rect, { top: top - 12, bottom: bottom + 12, width: window.innerWidth }));
  }

  function show(index = Math.max(0, selected)) {
    if (props.disabled || options.length === 0) return;
    trigger.current?.focus();
    if (trigger.current instanceof HTMLInputElement) trigger.current.select();
    setPopupLabel(props["aria-label"] ?? (trigger.current?.labels?.[0]?.textContent?.trim() || undefined));
    setModal(trigger.current?.closest<HTMLDialogElement>("dialog[open]") ?? null);
    place();
    search.current = { text: "", time: 0 };
    setActive(index);
    setOpen(true);
  }

  function choose(index: number) {
    const option = visible[index];
    if (!option || option.disabled) return;
    if (option.value !== value) {
      if (props.value === undefined) setStored(option.value);
      props.onChange?.(option.value);
    }
    setOpen(false);
    setText(null);
    trigger.current?.focus();
  }

  function type(next: string) {
    if (!expanded) show();
    setText(next);
    // Prefer the first real match over a pinned entry such as "New category".
    const filtered = filterGroups(groups, next).flatMap((group) => group.options);
    setActive(Math.max(0, filtered.findIndex((option) => !option.pinned)));
  }

  useEffect(() => {
    const markScroll = (event: Event) => {
      const target = event.target;
      if (touch.current && (target === document || target === window || (target instanceof Node && target.contains(trigger.current)))) {
        touch.current.scrolled = true;
      }
    };
    window.addEventListener("scroll", markScroll, true);
    return () => window.removeEventListener("scroll", markScroll, true);
  }, []);

  useEffect(() => {
    const form = trigger.current?.form;
    if (!form || props.value !== undefined) return;
    const reset = () => { setStored(initial); setOpen(false); setText(null); };
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [initial, props.value]);

  useEffect(() => {
    if (!expanded) return;
    const outside = (event: PointerEvent) => {
      if (!trigger.current?.contains(event.target as Node) && !popup.current?.contains(event.target as Node)) setOpen(false);
    };
    const reposition = () => place();
    const onScroll = () => {
      const field = trigger.current;
      if (field && !triggerInLayoutViewport(field.getBoundingClientRect(), window.innerWidth, window.innerHeight)) {
        setOpen(false);
        setText(null);
      } else {
        place();
      }
    };
    const frame = requestAnimationFrame(reposition);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", onScroll, true);
    window.visualViewport?.addEventListener("resize", reposition);
    window.visualViewport?.addEventListener("scroll", reposition);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", onScroll, true);
      window.visualViewport?.removeEventListener("resize", reposition);
      window.visualViewport?.removeEventListener("scroll", reposition);
    };
  }, [expanded]);

  // A modal makes everything outside it inert. Keep the list inside it, in the top layer.
  useLayoutEffect(() => {
    if (expanded && modal) popup.current?.showPopover();
  }, [expanded, modal]);

  useEffect(() => {
    if (expanded) document.getElementById(`${popupId}-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [expanded, activeIndex, popupId]);

  function keyDown(event: KeyboardEvent<HTMLButtonElement | HTMLInputElement>) {
    if (event.key === "Tab") { setOpen(false); setText(null); return; }
    if (event.key === "Escape") {
      if (expanded) { event.preventDefault(); event.stopPropagation(); setOpen(false); setText(null); trigger.current?.focus(); }
      return;
    }
    // In the search box these keys edit the text; Enter is still handled below so it never submits the form.
    if (searchable && (event.key === "Home" || event.key === "End" || event.key === " " || event.key.length === 1)) return;
    const now = Date.now();
    const continuingSearch = search.current.text !== "" && now - search.current.time < 700;
    if (["ArrowDown", "ArrowUp", "Home", "End", "Enter", " "].includes(event.key) && !(event.key === " " && continuingSearch)) {
      event.preventDefault();
      if (!options.length) return;
      if (event.key === "Home" || event.key === "End") {
        const index = event.key === "Home" ? 0 : visible.length - 1;
        if (expanded) setActive(index); else show(index);
      } else if (!expanded) {
        show();
      } else if (event.key === "Enter" || event.key === " ") {
        choose(activeIndex);
      } else {
        setActive(Math.max(0, Math.min(visible.length - 1, activeIndex + (event.key === "ArrowDown" ? 1 : -1))));
      }
      return;
    }
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const text = (continuingSearch ? search.current.text : "") + event.key.toLocaleLowerCase();
    const prefix = [...text].every((letter) => letter === text[0]) ? text[0] : text;
    const current = expanded ? activeIndex : selected;
    // Extending a prefix keeps the current match; single/repeated letters cycle to the next.
    const start = prefix.length > 1 ? current - 1 : current;
    const match = options.findIndex((_, offset) => options[(start + offset + 1 + options.length) % options.length].label.toLocaleLowerCase().startsWith(prefix));
    if (match >= 0) {
      const index = (start + match + 1 + options.length) % options.length;
      if (expanded) setActive(index); else show(index);
    }
    search.current = { text, time: now };
  }

  let offset = 0;
  return (
    <>
      {props.name && (props.required && value === ""
        // A hidden input skips validation; an invisible empty required one blocks submit like a native select.
        ? <input className="select-required" name={props.name} value="" onChange={() => {}} required tabIndex={-1} aria-hidden disabled={props.disabled} />
        : <input type="hidden" name={props.name} value={value} disabled={props.disabled} />)}
      {searchable ? (
        <div className="select-search">
          <input
            ref={trigger as RefObject<HTMLInputElement>} id={props.id} className="field" type="text" role="combobox" autoComplete="off" autoCapitalize="off" spellCheck={false}
            disabled={props.disabled} aria-label={props["aria-label"]} aria-expanded={expanded} aria-haspopup="listbox" aria-autocomplete="list" aria-controls={expanded ? popupId : undefined}
            aria-activedescendant={expanded && visible.length ? `${popupId}-${activeIndex}` : undefined} aria-describedby={props["aria-describedby"]} aria-required={props.required || undefined}
            value={text ?? options[selected]?.label ?? ""} onChange={(event) => type(event.target.value)}
            onFocus={(event) => event.target.select()}
            onPointerDown={(event) => { touchClick.current = event.pointerType === "touch"; touch.current = event.pointerType === "touch" ? { id: event.pointerId, scrolled: false } : null; }}
            onPointerCancel={(event) => { if (touch.current?.id === event.pointerId) touch.current = null; }}
            onPointerUp={(event) => {
              const start = touch.current;
              touch.current = null;
              if (isTouchTap(start, event.pointerId) && !expanded) show();
            }}
            onClick={(event) => { if (event.detail !== 0 && touchClick.current) { touchClick.current = false; return; } if (!expanded) show(); }} onKeyDown={keyDown}
            onBlur={blur}
          />
          <Icon name="chevron" size={18} />
        </div>
      ) : (
        <button
          ref={trigger as RefObject<HTMLButtonElement>} id={props.id} className="field select-trigger" type="button" role="combobox"
          disabled={props.disabled} aria-label={props["aria-label"]} aria-expanded={expanded} aria-haspopup="listbox" aria-controls={expanded ? popupId : undefined}
          aria-activedescendant={expanded ? `${popupId}-${activeIndex}` : undefined} aria-describedby={props["aria-describedby"]} aria-required={props.required || undefined}
          onClick={() => expanded ? setOpen(false) : show()} onKeyDown={keyDown}
          onBlur={blur}
        >
          <span>{options[selected]?.label ?? "\u2014"}</span><Icon name="chevron" size={18} />
        </button>
      )}
      {expanded && createPortal(
        <div ref={popup} id={popupId} role="listbox" aria-label={popupLabel} aria-labelledby={popupLabel ? undefined : props.id} className="select-popup" style={position}
          popover={modal ? "manual" : undefined}
          onPointerDown={(event) => { pressing.current = true; event.preventDefault(); }} onPointerUp={releaseSoon} onPointerCancel={releaseSoon}>
          {visible.length === 0 && <div className="select-empty" role="status">{document.documentElement.lang === "it" ? "Nessun risultato" : "No results"}</div>}
          {shown.map((group, groupIndex) => {
            const items = group.options.map((option) => {
              const index = offset++;
              return <div
                key={option.value} id={`${popupId}-${index}`} role="option" aria-selected={value === option.value} aria-disabled={option.disabled || undefined}
                className={`select-option${index === activeIndex ? " is-active" : ""}${option.disabled ? " is-disabled" : ""}`}
                onClick={() => choose(index)}
              >{option.label}</div>;
            });
            return group.label ? <div key={groupIndex} role="group" aria-labelledby={`${popupId}-group-${groupIndex}`}>
              <div id={`${popupId}-group-${groupIndex}`} className="select-group-label">{group.label}</div>{items}
            </div> : <Fragment key={groupIndex}>{items}</Fragment>;
          })}
        </div>, modal ?? document.body,
      )}
    </>
  );
}
