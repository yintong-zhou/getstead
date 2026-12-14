"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { duration, rise } from "@/lib/motion";
import { formatEuros, localeTags, type Locale } from "@/server/locale";
import { finalCost, statementMetrics } from "@/server/property/statement-calc";
import type { Statement, StatementHistory } from "@/server/property/statements";
import { useCappedList } from "../capped-list";
import { cashFlowCopy } from "../cash-flow/copy";
import { NoticeLine } from "../cash-flow/use-action";
import { Bar } from "../charts/bar";
import { BarChart } from "../charts/bar-chart";
import { BarXAxis } from "../charts/bar-x-axis";
import { Grid } from "../charts/grid";
import { ChartTooltip } from "../charts/tooltip";
import { useConfirm } from "../confirm-dialog";
import { euros } from "../euros";
import { formatMonth } from "../format";
import { Icon } from "../icon";
import { InfoTip } from "../info-tip";
import { propertyCopy } from "./copy";
import { Choice, propertyCall, usePropertyAction } from "./forms";
import { StatementForm } from "./statement-form";
import { statementFormCopy } from "./statement-form-copy";

function periodLabel({ periodStart, periodEnd }: Statement, locale: Locale) {
  const start = periodStart.slice(0, 7), end = periodEnd.slice(0, 7);
  if (start === end) return formatMonth(start, locale);
  if (start.slice(0, 4) === end.slice(0, 4) && start.endsWith("-01") && end.endsWith("-12")) return start.slice(0, 4);
  return formatMonth(start, locale) + " – " + formatMonth(end, locale);
}

function Trend({ locale, history }: { locale: Locale; history: StatementHistory }) {
  const { statements, categories } = history;
  const copy = propertyCopy[locale], form = statementFormCopy[locale];
  const [selected, setSelected] = useState("");
  const used = new Set(statements.flatMap((row) => row.items.map((item) => item.categoryId)));
  const options = categories.filter((row) => used.has(row.id)).map((row) => ({ value: row.id, label: row.name }));
  const category = options.find((option) => option.value === selected);
  const title = category?.label ?? form.final;
  const metrics = statementMetrics(statements[0], statements[1]);
  const percent = metrics.changeBps === null ? null : new Intl.NumberFormat(localeTags[locale], {
    style: "percent", signDisplay: "exceptZero", maximumFractionDigits: 2,
  }).format(metrics.changeBps / 10_000);
  const data = statements.map((row) => {
    const period = periodLabel(row, locale);
    const label = period.length === 4 ? period : row.periodEnd.slice(5, 7) + "/" + row.periodEnd.slice(0, 4);
    // A simple statement has no breakdown. A balanced breakdown omitting this category contributes zero.
    const cents = !category ? finalCost(row) : !row.items.length ? null
      : row.items.find((item) => item.categoryId === category.value)?.amountCents ?? 0;
    return { label, period, cents };
  }).reverse();
  const missing = data.filter((point) => point.cents === null).map((point) => point.period);
  const amount = (value: unknown) => typeof value === "number" ? formatEuros(value, locale) : copy.missing;

  return <>
    <dl className="property-metrics statement-metrics">
      <div><dt>{copy.latest} · {periodLabel(statements[0], locale)}</dt><dd className="amount cost-strong">{euros(metrics.cents, locale)}</dd></div>
      <div><dt className="label-row">{copy.change}<InfoTip text={copy.changeHint} /></dt>
        <dd className="amount">{metrics.changeCents === null ? "–" : euros(metrics.changeCents, locale, { showPlus: true })}
          {percent && <span> ({percent})</span>}</dd></div>
      <div><dt>{copy.monthly}</dt><dd className="amount">{euros(metrics.monthlyCents, locale)}</dd></div>
    </dl>
    {options.length > 0 && <div className="statement-filter">
      <Choice label={copy.series} value={category?.value ?? ""} onChange={setSelected} options={[{ value: "", label: form.final }, ...options]} />
    </div>}
    <motion.div key={category?.value ?? ""} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: duration.base }}
      role="img" aria-label={[title, ...data.map((point) => point.period + " " + amount(point.cents))].join(", ")}>
      <BarChart data={data} xDataKey="label" aspectRatio="auto" className="statement-chart" animationDuration={0} barGap={data.length < 3 ? 0.6 : 0.35}
        margin={{ top: 16, right: 24, bottom: 34, left: 24 }}>
        <Grid horizontal numTicksRows={4} />
        <Bar dataKey="cents" fill="var(--chart-1)" lineCap={4} showValue valueLabelFormatter={amount}
          valueLabelColor="light-dark(white, var(--bg))" />
        <BarXAxis maxLabels={{ base: 3, sm: 7, lg: 10 }} />
        <ChartTooltip rows={(point) => [{ color: "var(--chart-1)", label: String(point.period), value: amount(point.cents) }]} />
      </BarChart>
    </motion.div>
    {missing.length > 0 && <p className="hint">{copy.missing} · {missing.join(", ")}</p>}
  </>;
}

export function StatementHistoryCard({ locale, history, propertyId, today }: {
  locale: Locale; history: StatementHistory; propertyId: string; today: string;
}) {
  const copy = propertyCopy[locale], form = statementFormCopy[locale], shared = cashFlowCopy[locale];
  const [editing, setEditing] = useState<Statement | "new" | null>(null);
  const [expanded, setExpanded] = useState<string>();
  const action = usePropertyAction(locale);
  const { confirm, dialog } = useConfirm(shared.cancel);
  const { shown, toggle } = useCappedList(locale, history.statements);
  const categories = new Map(history.categories.map((row) => [row.id, row.name]));

  return <section className="card" aria-labelledby="statement-history-title">
    <div className="property-head">
      <h2 id="statement-history-title">{copy.history}</h2>
      <button className="button button-solid" type="button" aria-haspopup="dialog" onClick={() => setEditing("new")}>
        <Icon name="plus" size={16} />{form.add}
      </button>
    </div>
    <p className="hint">{copy.historyHint}</p>
    <NoticeLine notice={action.notice} />
    {!shown.length ? <p className="empty-inline">{copy.historyEmpty}</p> : <>
      <Trend locale={locale} history={history} />
      <ul className="rows">
        {shown.map((row) => {
          const label = periodLabel(row, locale);
          const open = expanded === row.id;
          return <li key={row.id} className="property-charge">
            <button type="button" className="property-list-link statement-toggle" aria-expanded={open}
              onClick={() => setExpanded(open ? undefined : row.id)}>
              <span className="property-list-main"><strong>{label}</strong>
                <span className="property-list-meta">{row.items.length ? form.advanced : form.simple}</span>
              </span>
              <strong className="amount">{euros(finalCost(row), locale)}</strong><Icon name="chevron" size={18} />
            </button>
            {open && <motion.div initial={{ opacity: 0, y: rise }} animate={{ opacity: 1, y: 0 }} transition={{ duration: duration.base }}>
              <dl className="statement-breakdown">
                {row.items.map((item) => <div key={item.categoryId}><dt>{categories.get(item.categoryId)}</dt>
                  <dd className="amount">{euros(item.amountCents, locale)}</dd></div>)}
                <div><dt>{copy.statementTotal}</dt><dd className="amount">{euros(row.totalCents, locale)}</dd></div>
                <div><dt>{form.adjustment}</dt><dd className="amount">{euros(row.adjustmentCents, locale, { showPlus: true })}</dd></div>
                <div><dt>{form.final}</dt><dd className="amount">{euros(finalCost(row), locale)}</dd></div>
              </dl>
              <div className="property-actions">
                <button className="button" type="button" aria-haspopup="dialog" disabled={action.pending} onClick={() => setEditing(row)}>{shared.edit}</button>
                <button className="button button-quiet" type="button" disabled={action.pending} onClick={async () => {
                  if (await confirm(label + " · " + copy.deleteStatement, shared.delete, true)) {
                    await action.run(() => propertyCall("DELETE", "/statements/" + row.id, { version: row.version }), copy.statementDeleted);
                  }
                }}>{shared.delete}</button>
              </div>
            </motion.div>}
          </li>;
        })}
      </ul>
      {toggle}
    </>}
    {editing && <StatementForm locale={locale} propertyId={propertyId} today={today} history={history}
      statement={editing === "new" ? undefined : editing} onClose={(saved) => {
        setEditing(null);
        if (saved) action.setNotice({ kind: "ok", text: copy.statementSaved });
      }} />}
    {dialog}
  </section>;
}
