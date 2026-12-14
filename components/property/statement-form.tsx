"use client";

import { motion } from "motion/react";
import { useId, useState } from "react";
import { duration, rise } from "@/lib/motion";
import { addMonths, FIRST_MONTH, monthOf } from "@/server/cash-flow/dates";
import type { Locale } from "@/server/locale";
import { finalCost, MAX_STATEMENT_ITEMS, periodsOverlap } from "@/server/property/statement-calc";
import type { CondoCategoryDto, Statement, StatementHistory } from "@/server/property/statements";
import { amountInputProps } from "../amount-input";
import { call } from "../cash-flow/api";
import { cashFlowCopy } from "../cash-flow/copy";
import { useConfirm } from "../confirm-dialog";
import { DateField } from "../date-field";
import { euros } from "../euros";
import { FormModal } from "../form-modal";
import { Icon } from "../icon";
import { editableEuros } from "../money";
import { propertyCopy } from "./copy";
import { Choice, Input, propertyCall, usePropertyAction } from "./forms";
import { parseStatementAmount, statementAmounts, statementPeriod } from "./statement-draft";
import { statementFormCopy } from "./statement-form-copy";
import "./statement-form.css";

const enter = { initial: { opacity: 0, y: rise }, animate: { opacity: 1, y: 0 }, transition: { duration: duration.base } };

function CategoryManager({ locale, propertyId, categories, inDraft, onSaved, onClose }: {
  locale: Locale; propertyId: string; categories: CondoCategoryDto[]; inDraft: (id: string) => boolean;
  onSaved: (category: CondoCategoryDto) => void; onClose: () => void;
}) {
  const copy = statementFormCopy[locale];
  const shared = cashFlowCopy[locale];
  const action = usePropertyAction(locale);
  const [editing, setEditing] = useState<CondoCategoryDto>();
  const [name, setName] = useState("");
  const archived = categories.filter((row) => row.archived);
  const suggestions = copy.starters.filter((label) => !categories.some((row) => row.name.toLowerCase() === label.toLowerCase()));

  async function save(data: { name: string } | { archived: boolean }, id?: string) {
    if ("archived" in data && data.archived && id && inDraft(id)) {
      action.setNotice({ kind: "error", text: copy.clear });
      return;
    }
    const result = await action.run(() => id
      ? call<CondoCategoryDto>("PATCH", `/condo-categories/${id}`, data, "/api/property")
      : call<CondoCategoryDto>("POST", "/condo-categories", { propertyId, ...data }, "/api/property"), shared.saved);
    if (!result) return;
    onSaved(result.data);
    if ("name" in data && (id || data.name === name)) { setName(""); setEditing(undefined); }
  }

  const row = (category: CondoCategoryDto) => <li className="property-line" key={category.id}>
    <span>{category.name}</span>
    <div className="property-actions">
      {!category.archived && <button type="button" className="button button-quiet" aria-label={`${shared.edit} ${category.name}`}
        onClick={() => { setEditing(category); setName(category.name); document.getElementById("statement-category-name")?.focus(); }}>{shared.edit}</button>}
      <button type="button" className="button" aria-label={`${category.archived ? shared.restore : shared.archive} ${category.name}`}
        onClick={() => save({ archived: !category.archived }, category.id)}>{category.archived ? shared.restore : shared.archive}</button>
    </div>
  </li>;
  return <FormModal title={copy.manage} titleId="statement-category-title" cancelLabel={copy.done} onClose={() => { if (!action.pending) onClose(); }}>
    <motion.form {...enter} onSubmit={(event) => { event.preventDefault(); void save({ name }, editing?.id); }}>
      <fieldset disabled={action.pending} className="statement-form">
        <p className="hint">{copy.categoryHint}</p>
        <div className="form-field">
          <label htmlFor="statement-category-name">{editing ? copy.change : copy.newCategory}</label>
          <input className="field" id="statement-category-name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} />
        </div>
        <div className="form-actions">
          <button type="submit" className="button button-solid" disabled={!name.trim()}>{editing ? shared.save : shared.add}</button>
          {editing && <button className="button button-quiet" type="button" onClick={() => { setName(""); setEditing(undefined); }}>{shared.cancel}</button>}
        </div>
        {action.notice && <div role="status" className={`notice notice-${action.notice.kind}`}>{action.notice.text}</div>}
        {!editing && suggestions.length > 0 && <>
          <h4>{copy.suggestions}</h4>
          <div className="property-actions">{suggestions.map((label) => <button key={label} type="button" className="button"
            onClick={() => save({ name: label })}><Icon name="plus" size={16} />{label}</button>)}</div>
        </>}
        <ul className="statement-categories">{categories.filter((category) => !category.archived).map(row)}</ul>
        {archived.length > 0 && <details className="property-details">
          <summary>{copy.archived} ({archived.length})<Icon name="chevron" size={18} /></summary>
          <ul className="statement-categories">{archived.map(row)}</ul>
        </details>}
      </fieldset>
    </motion.form>
  </FormModal>;
}

export function StatementForm({ locale, propertyId, today, history, statement, onClose }: {
  locale: Locale; propertyId: string; today: string; history: StatementHistory; statement?: Statement; onClose: (saved?: boolean) => void;
}) {
  const copy = statementFormCopy[locale];
  const shared = cashFlowCopy[locale];
  const action = usePropertyAction(locale);
  const { confirm, dialog } = useConfirm(shared.cancel);
  const id = useId();
  const year = Number(today.slice(0, 4)) - 1;
  const [start, setStart] = useState(statement ? monthOf(statement.periodStart) : `${year}-01`);
  const [end, setEnd] = useState(statement ? monthOf(statement.periodEnd) : `${year}-12`);
  const [total, setTotal] = useState(statement ? editableEuros(statement.totalCents, locale) : "");
  const [kind, setKind] = useState(statement?.adjustmentCents ? statement.adjustmentCents > 0 ? "debit" : "credit" : "none");
  const [adjustment, setAdjustment] = useState(statement?.adjustmentCents ? editableEuros(statement.adjustmentCents, locale) : "");
  const [advanced, setAdvanced] = useState(Boolean(statement?.items.length));
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(
    statement?.items.map((item) => [item.categoryId, editableEuros(item.amountCents, locale)]) ?? [],
  ));
  const [categories, setCategories] = useState(history.categories);
  const [managing, setManaging] = useState(false);
  const linked = (categoryId: string) => statement?.items.some((item) => item.categoryId === categoryId);
  const visible = categories.filter((category) => !category.archived || linked(category.id));
  const period = statementPeriod(start, end, today);
  const { totalCents, adjustmentCents, items, remainder } = statementAmounts(total, kind, adjustment, advanced ? amounts : {});
  const overlap = period && history.statements.some((row) => row.id !== statement?.id && periodsOverlap(row, period.dates));
  const tooManyItems = items !== null && items.length > MAX_STATEMENT_ITEMS;
  const valid = period && !overlap && !tooManyItems && totalCents !== null && adjustmentCents !== null && (!advanced || remainder === 0);
  const invalid = (total && totalCents === null) || (adjustment && adjustmentCents === null) || !items;
  const money = (label: string, value: string, set: (value: string) => void, required = true) =>
    <Input label={label} {...amountInputProps(locale, parseStatementAmount, set)} required={required} value={value}
      aria-invalid={Boolean(value.trim() && parseStatementAmount(value) === null)} onChange={(event) => set(event.target.value)} />;

  return <>
    <FormModal title={statement ? copy.edit : copy.add} titleId={id} cancelLabel={shared.cancel} onClose={() => { if (!action.pending) onClose(); }}>
      <motion.form {...enter} onSubmit={async (event) => {
        event.preventDefault();
        if (!period || !valid || action.pending) return;
        const form = event.currentTarget;
        const another = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "another";
        if (!advanced && (statement?.items.length || Object.values(amounts).some((value) => value.trim()))
          && !await confirm(copy.remove, shared.save, true)) return;
        const body = { ...period.dates, totalCents, adjustmentCents, items };
        const saved = await action.run(() => statement ? propertyCall("PATCH", `/statements/${statement.id}`, { ...body, version: statement.version })
          : propertyCall("POST", "/statements", { propertyId, ...body }), copy.saved);
        if (!saved) return;
        if (!another || !period.previous) return onClose(true);
        setStart(period.previous.start);
        setEnd(period.previous.end);
        setTotal(""); setKind("none"); setAdjustment(""); setAmounts({});
        form.closest("dialog")?.scrollTo(0, 0);
        requestAnimationFrame(() => form.querySelector<HTMLInputElement>("input[type=month]")?.focus());
      }}>
        <fieldset className="statement-form" disabled={action.pending}>
          <fieldset className="segmented">
            <legend className="visually-hidden">{copy.mode}</legend>
            {[false, true].map((mode) => <label key={String(mode)} className={advanced === mode ? "is-selected" : undefined}>
              <input type="radio" name="mode" checked={advanced === mode} onChange={() => setAdvanced(mode)} />
              {mode ? copy.advanced : copy.simple}
            </label>)}
          </fieldset>
          {action.notice?.kind === "ok" && <div role="status" className="notice notice-ok">{action.notice.text}</div>}
          <div className="form-grid">
            <div className="form-field">
              <label htmlFor={`${id}-start`}>{copy.from}</label>
              <DateField locale={locale} id={`${id}-start`} type="month" min={FIRST_MONTH} max={addMonths(monthOf(today), -1)} required value={start} onValueChange={setStart} />
            </div>
            <div className="form-field">
              <label htmlFor={`${id}-end`}>{copy.to}</label>
              <DateField locale={locale} id={`${id}-end`} type="month" min={FIRST_MONTH} max={addMonths(monthOf(today), -1)} required value={end} onValueChange={setEnd} />
            </div>
          </div>
          {(!period || overlap) && <span className="statement-warning" role="status">
            {overlap ? propertyCopy[locale].errors.statement_overlap : copy.periodError}
          </span>}
          <div className="form-grid">
            {money(copy.total, total, setTotal)}
            <Choice label={copy.adjustment} value={kind} onChange={setKind} options={[
              { value: "none", label: copy.none }, { value: "debit", label: copy.debit }, { value: "credit", label: copy.credit },
            ]} />
            {kind !== "none" && money(copy.adjustmentAmount, adjustment, setAdjustment)}
          </div>
          <p className="hint">{copy.totalHint}</p>
          {advanced && <motion.div className="statement-categories" {...enter}>
            <div className="property-line">
              <h4>{copy.breakdown}</h4>
              <button type="button" className="button" aria-haspopup="dialog" onClick={() => setManaging(true)}>{copy.manage}</button>
            </div>
            {visible.length ? <div className="form-grid">
              {visible.map((row) => <div key={row.id}>{money(row.name + (row.archived ? ` · ${shared.archivedSuffix}` : ""),
                amounts[row.id] ?? "", (value) => setAmounts((draft) => ({ ...draft, [row.id]: value })), false)}</div>)}
            </div> : <p className="hint">{copy.empty}</p>}
            {tooManyItems && <span role="alert" className="statement-warning">{propertyCopy[locale].errors.statement_item_limit}</span>}
            {!tooManyItems && remainder !== null && <div role="status" className={remainder === 0 ? "statement-success" : "property-line"}>
              {remainder === 0 ? copy.balanced : <>
                <span>{remainder > 0 ? copy.remaining : copy.excess}</span>
                <strong className={remainder < 0 ? "amount statement-warning" : "amount"}>{euros(Math.abs(remainder), locale)}</strong>
              </>}
            </div>}
          </motion.div>}
          {invalid && <span role="status" className="statement-warning">{copy.invalid}</span>}
          <div className="property-line statement-summary">
            <span>{copy.final}</span>
            <strong className="amount">{totalCents !== null && adjustmentCents !== null ? euros(finalCost({ totalCents, adjustmentCents }), locale) : "–"}</strong>
          </div>
          {action.notice?.kind === "error" && <div role="alert" className="notice notice-error">{action.notice.text}</div>}
          <div className="form-actions">
            <button type="submit" className="button button-solid" disabled={!valid}>{action.pending ? shared.saving : shared.save}</button>
            {!statement && <button type="submit" value="another" className="button" disabled={!valid || !period?.previous}>{copy.another}</button>}
          </div>
        </fieldset>
      </motion.form>
    </FormModal>
    {managing && <CategoryManager locale={locale} propertyId={propertyId} categories={categories}
      inDraft={(key) => !linked(key) && Boolean(amounts[key]?.trim())}
      onSaved={(row) => setCategories((rows) => rows.some((item) => item.id === row.id)
        ? rows.map((item) => item.id === row.id ? row : item) : [...rows, row])}
      onClose={() => setManaging(false)} />}
    {dialog}
  </>;
}
