"use client";

import { useCappedList } from "../capped-list";
import { DateField } from "../date-field";
import { useId, useState, type FormEvent } from "react";
import type { AccountDto, CategoryDto } from "@/server/cash-flow/catalog";
import type { OccurrenceRef, TemplateDto } from "@/server/cash-flow/recurring";
import { type Locale } from "@/server/locale";
import { formatDay } from "../format";
import { amountInputProps } from "../amount-input";
import { editableEuros, parseEuros } from "../money";
import { Icon } from "../icon";
import { Select } from "../select";
import { useConfirm } from "../confirm-dialog";
import { call } from "./api";
import { MovementPicker } from "./movement-picker";
import { cashFlowCopy } from "./copy";
import { NoticeLine, useAction } from "./use-action";
import { euros } from "@/components/euros";

type Props = {
  locale: Locale;
  today: string;
  accounts: AccountDto[];
  categories: CategoryDto[];
  templates: TemplateDto[];
  due: OccurrenceRef[];
  upcoming: OccurrenceRef[];
  skipped: OccurrenceRef[];
};

const days = (locale: Locale) => (locale === "it" ? { today: "Oggi", yesterday: "Ieri" } : { today: "Today", yesterday: "Yesterday" });

/** Booked expenses in the template's account, nearest to the due date first (the shared picker). */
function MatchPanel({ locale, template, dueDate, onDone }: { locale: Locale; template: TemplateDto; dueDate: string; onDone: () => void }) {
  const copy = cashFlowCopy[locale];
  return <MovementPicker locale={locale} onDone={onDone} success={copy.matched}
    path={(query) => { query.set("templateId", template.id); query.set("dueDate", dueDate); return `/recurring/candidates?${query}`; }}
    link={(movementId) => call("POST", "/recurring/occurrences", { action: "match", templateId: template.id, dueDate, movementId })} />;
}

function DueRow({ locale, template, dueDate, today }: { locale: Locale; template: TemplateDto; dueDate: string; today: string }) {
  const copy = cashFlowCopy[locale];
  const id = useId();
  const { pending, notice, run, setNotice } = useAction(locale);
  const [amount, setAmount] = useState(editableEuros(template.amountCents, locale));
  const [matching, setMatching] = useState(false);

  async function confirm(event: FormEvent) {
    event.preventDefault();
    const cents = parseEuros(amount);
    if (!cents) return setNotice({ kind: "error", text: `${copy.errors.validation} (${copy.fields.amountCents})` });
    await run(() => call("POST", "/recurring/occurrences", {
      action: "confirm", templateId: template.id, dueDate, ...(cents !== template.amountCents ? { amountCents: cents } : {}),
    }), copy.confirmed);
  }

  return (
    <li className="movement">
      <div className="data-row">
        <span className="row-icon tone-amber"><Icon name="recurring" size={20} /></span>
        <div className="row-text">
          <p>{template.description}</p>
          <span>{copy.dueOn} {formatDay(dueDate, locale, today, days(locale))} · {copy.frequencies[template.frequency]}</span>
        </div>
      </div>
      <form className="due-actions" onSubmit={confirm}>
        <div className="form-field">
          <label htmlFor={id}>{copy.expectedAmount} (€)</label>
          <input id={id} className="field amount-field" {...amountInputProps(locale, parseEuros, setAmount)} value={amount} onChange={(event) => setAmount(event.target.value)} required />
        </div>
        <div className="form-actions">
          <button className="button button-solid" type="submit" disabled={pending}><Icon name="check" size={16} />{copy.confirm}</button>
          <button className="button" type="button" onClick={() => setMatching((value) => !value)} aria-expanded={matching}>{copy.matchOccurrence}</button>
          <button
            className="button button-quiet" type="button" disabled={pending}
            onClick={() => run(() => call("POST", "/recurring/occurrences", { action: "skip", templateId: template.id, dueDate }), copy.skipped)}
          >
            {copy.skipOccurrence}
          </button>
        </div>
      </form>
      {matching && <MatchPanel locale={locale} template={template} dueDate={dueDate} onDone={() => setMatching(false)} />}
      <NoticeLine notice={notice} />
    </li>
  );
}

function NewTemplate({ locale, today, accounts, categories, onDone }: Pick<Props, "locale" | "today" | "accounts" | "categories"> & { onDone: () => void }) {
  const copy = cashFlowCopy[locale];
  const ids = useId();
  const { pending, notice, run, setNotice } = useAction(locale);
  const active = accounts.filter((account) => !account.archived);
  const expense = categories.filter((category) => !category.archived && category.kind === "EXPENSE");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const cents = parseEuros(String(data.get("amount") ?? ""));
    if (!cents) return setNotice({ kind: "error", text: `${copy.errors.validation} (${copy.fields.amountCents})` });
    const result = await run(() => call("POST", "/recurring", {
      accountId: String(data.get("accountId")),
      categoryId: String(data.get("categoryId") ?? "") || null,
      description: String(data.get("description") ?? ""),
      amountCents: cents,
      frequency: String(data.get("frequency")),
      startDate: String(data.get("startDate")),
      ...(data.get("endDate") ? { endDate: String(data.get("endDate")) } : {}),
    }), copy.templateSaved);
    if (result) onDone();
  }

  return (
    <form className="movement-form" aria-label={copy.newTemplate} onSubmit={submit}>
        <div className="form-grid">
          <div className="form-field wide">
            <label htmlFor={`${ids}description`}>{copy.description}</label>
            <input id={`${ids}description`} name="description" className="field" maxLength={200} required />
          </div>
          <div className="form-field">
            <label htmlFor={`${ids}account`}>{copy.account}</label>
            <Select id={`${ids}account`} name="accountId" options={active.map((account) => ({ value: account.id, label: account.name }))} />
          </div>
          <div className="form-field">
            <label htmlFor={`${ids}category`}>{copy.category}</label>
            <Select id={`${ids}category`} name="categoryId" options={[
              { value: "", label: copy.noCategory }, ...expense.map((category) => ({ value: category.id, label: category.name })),
            ]} />
          </div>
          <div className="form-field">
            <label htmlFor={`${ids}amount`}>{copy.expectedAmount} (€)</label>
            <input id={`${ids}amount`} name="amount" className="field amount-field" {...amountInputProps(locale, parseEuros)} placeholder="0,00" autoComplete="off" required />
          </div>
          <div className="form-field">
            <label htmlFor={`${ids}frequency`}>{copy.frequency}</label>
            <Select id={`${ids}frequency`} name="frequency" defaultValue="MONTHLY" options={
              (["WEEKLY", "MONTHLY", "YEARLY"] as const).map((value) => ({ value, label: copy.frequencies[value] }))
            } />
          </div>
          <div className="form-field">
            <label htmlFor={`${ids}start`}>{copy.startDate}</label>
            <DateField locale={locale} id={`${ids}start`} name="startDate" type="date" defaultValue={today} required />
          </div>
          <div className="form-field">
            <label htmlFor={`${ids}end`}>{copy.endDate}</label>
            <DateField locale={locale} id={`${ids}end`} name="endDate" type="date" />
          </div>
        </div>
        <div className="form-actions">
          <button className="button button-solid" type="submit" disabled={pending}>{pending ? copy.saving : copy.addTemplate}</button>
          <button className="button button-quiet" type="button" onClick={onDone}>{copy.cancel}</button>
        </div>
        <NoticeLine notice={notice} />
      </form>
  );
}

export function RecurringView(props: Props) {
  const { locale, today, accounts, templates, due, upcoming } = props;
  const copy = cashFlowCopy[locale];
  const { pending, notice, run } = useAction(locale);
  const { confirm, dialog } = useConfirm(copy.cancel);
  const [showArchived, setShowArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const archivedId = useId();
  const byId = new Map(templates.map((template) => [template.id, template]));
  const accountName = new Map(accounts.map((account) => [account.id, account.name]));
  const nextFor = new Map(upcoming.map((item) => [item.templateId, item.dueDate]));
  const active = templates.filter((template) => !template.archived);
  const archived = templates.filter((template) => template.archived);
  const skipped = props.skipped.filter((item) => !byId.get(item.templateId)?.archived);
  const dueList = useCappedList(locale, due, 8);
  const activeList = useCappedList(locale, active, 8);

  const renderTemplate = (template: TemplateDto) => {
    const nextDue = nextFor.get(template.id);
    return <li className="manage-row" key={template.id}>
      <span className="row-icon tone-amber"><Icon name="recurring" size={20} /></span>
      <div className="row-text">
        <p>{template.description}</p>
        <span>
          {copy.frequencies[template.frequency]} · {accountName.get(template.accountId)}
          {nextDue && ` · ${copy.nextDue} ${formatDay(nextDue, locale)}`}
        </span>
      </div>
      <span className="row-amount amount">{euros(-template.amountCents, locale)}</span>
      <div className="row-actions">
        {!template.archived && <button
          className="button button-quiet" type="button" disabled={pending}
          onClick={() => run(() => call("PATCH", `/recurring/${template.id}`, { archived: true }), copy.saved)}
        >
          {copy.archive}
        </button>}
        <button className="button button-quiet" type="button" disabled={pending} onClick={async () => {
          if (await confirm(copy.confirmDeleteRecurring(template.description), copy.delete, true)) {
            await run(() => call("DELETE", `/recurring/${template.id}`), copy.recurringDeleted);
          }
        }}>
          {copy.delete}
        </button>
      </div>
    </li>;
  };

  return (
    <div className="stack stack-fluid">
      <section className="card stack-half" aria-labelledby="due-title">
        <h2 id="due-title">{copy.dueSection}</h2>
        {due.length === 0 ? <p className="empty-inline">{copy.dueEmpty}</p> : (
          <ul className="rows movement-list">
            {dueList.shown.map((item) => {
              const template = byId.get(item.templateId);
              return template && <DueRow key={`${item.templateId}-${item.dueDate}`} locale={locale} template={template} dueDate={item.dueDate} today={today} />;
            })}
          </ul>
        )}
        {dueList.toggle}
        {skipped.length > 0 && (
          <details className="limit-details">
            <summary>{copy.skippedSection} ({skipped.length})</summary>
            <ul className="rows">
              {skipped.map((item) => (
                <li className="manage-row" key={`${item.templateId}-${item.dueDate}`}>
                  <div className="row-text"><p>{byId.get(item.templateId)?.description}</p><span>{formatDay(item.dueDate, locale)}</span></div>
                  <div className="row-actions">
                    <button
                      className="button button-quiet" type="button" disabled={pending}
                      onClick={() => run(() => call("POST", "/recurring/occurrences", { action: "unskip", templateId: item.templateId, dueDate: item.dueDate }), copy.saved)}
                    >
                      {copy.undoSkip}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
        <NoticeLine notice={notice} />
      </section>

      <section className="card stack-half" aria-labelledby="templates-title">
        <header className="card-head">
          <h2 id="templates-title">{copy.templatesSection}</h2>
          {accounts.some((account) => !account.archived) && (
            <button className="icon-button" type="button" aria-label={copy.newTemplate} aria-expanded={adding} onClick={() => setAdding((value) => !value)}>
              <Icon name="plus" size={20} />
            </button>
          )}
        </header>
        {adding && <NewTemplate locale={locale} today={today} accounts={accounts} categories={props.categories} onDone={() => setAdding(false)} />}
        {active.length === 0 ? <p className="empty-inline">{copy.templatesEmpty}</p> : <ul className="rows">{activeList.shown.map(renderTemplate)}</ul>}
        {activeList.toggle}
        <label className="recurring-archive-filter">
          <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.currentTarget.checked)} />
          {copy.showArchivedRecurring}
        </label>
        {showArchived && <section aria-labelledby={archivedId}>
          <h3 id={archivedId}>{copy.archivedRecurring}</h3>
          {archived.length === 0 ? <p className="empty-inline">{copy.archivedRecurringEmpty}</p> : <ul className="rows">{archived.map(renderTemplate)}</ul>}
        </section>}
      </section>

      {dialog}
    </div>
  );
}
