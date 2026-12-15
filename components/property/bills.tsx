"use client";

import { useState } from "react";
import { useCappedList } from "../capped-list";
import type { BillDto } from "@/server/property/bills";
import { formatEuros, type Locale } from "@/server/locale";
import { useConfirm } from "../confirm-dialog";
import { amountInputProps } from "../amount-input";
import { cashFlowCopy } from "../cash-flow/copy";
import { NoticeLine } from "../cash-flow/use-action";
import { Bar } from "../charts/bar";
import { BarChart } from "../charts/bar-chart";
import { BarXAxis } from "../charts/bar-x-axis";
import { Grid } from "../charts/grid";
import { ChartTooltip } from "../charts/tooltip";
import { euros } from "@/components/euros";
import { formatDate } from "../format";
import { editableEuros } from "../money";
import { BILL_TYPES, billYears } from "./bill-history";
import { propertyCopy } from "./copy";
import { Choice, dateBounds, Input, PropertyBlock, propertyCall, SaveButton, useFormModal, usePropertyAction, type PropertyRow, type Saved } from "./forms";
import { MAX_PAYABLE_CENTS, parseEurosUpTo } from "./numbers";

const typeColor = { ELECTRICITY: "var(--chart-3)", GAS: "var(--chart-1)", INTERNET: "var(--chart-2)" } as const;

/** Create (no `bill`) or edit form. The raw-material field exists for electricity and gas only. */
function BillForm({ locale, property, bill, today, onSaved }: { locale: Locale; property: PropertyRow; bill?: BillDto; today: string; onSaved: Saved }) {
  const copy = propertyCopy[locale];
  const action = usePropertyAction(locale);
  const [type, setType] = useState<string>(bill?.type ?? "ELECTRICITY");
  // Bills linked to a payment before the history-only phase keep their total: the server refuses to change it.
  const locked = bill?.payment != null;
  const parse = (value: string) => parseEurosUpTo(value, MAX_PAYABLE_CENTS);
  return <form onSubmit={async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (field: string) => String(data.get(field) ?? "").trim();
    const totalCents = locked ? bill.totalCents : parse(text("total"));
    if (totalCents === null) { action.setNotice({ kind: "error", text: copy.billTotalError }); return; }
    const rawText = type === "INTERNET" ? "" : text("rawMaterial");
    const rawMaterialCents = rawText ? parse(rawText) : null;
    if (rawText && (rawMaterialCents === null || rawMaterialCents > totalCents)) { action.setNotice({ kind: "error", text: copy.rawMaterialError }); return; }
    if (text("periodStart") > text("periodEnd")) { action.setNotice({ kind: "error", text: copy.periodError }); return; }
    const body = {
      type, provider: text("provider"), periodStart: text("periodStart"), periodEnd: text("periodEnd"), dueDate: text("dueDate"),
      totalCents, rawMaterialCents,
      ...(!bill && text("address") ? { address: text("address") } : {}),
    };
    if (await action.run(() => bill ? propertyCall("PATCH", `/bills/${bill.id}`, body) : propertyCall("POST", "/bills", { propertyId: property.id, ...body }), copy.billSaved)) onSaved(copy.billSaved);
  }}>
    <div className="form-grid">
      <Choice label={copy.billType} name="type" value={type} onChange={setType}
        options={Object.entries(copy.billTypes).map(([value, label]) => ({ value, label }))} />
      <Input label={copy.provider} name="provider" maxLength={80} required defaultValue={bill?.provider ?? ""} />
      <Input label={copy.periodStart} name="periodStart" {...dateBounds} dateLocale={locale} required defaultValue={bill?.periodStart ?? ""} />
      <Input label={copy.periodEnd} name="periodEnd" {...dateBounds} dateLocale={locale} required defaultValue={bill?.periodEnd ?? ""} />
      <Input label={copy.dueDate} name="dueDate" {...dateBounds} dateLocale={locale} required defaultValue={bill?.dueDate ?? today} />
      <Input label={copy.billTotal} name="total" {...amountInputProps(locale, parse)} required={!locked} disabled={locked}
        hint={locked ? copy.paidTotalLocked : undefined} defaultValue={bill ? editableEuros(bill.totalCents, locale) : ""} />
      {type !== "INTERNET" && <Input label={copy.rawMaterial} name="rawMaterial" {...amountInputProps(locale, parse)} hint={copy.rawMaterialHint}
        defaultValue={bill?.rawMaterialCents ? editableEuros(bill.rawMaterialCents, locale) : ""} />}
      {!bill && !property.address && <Input label={copy.billAddress} name="address" maxLength={200} autoComplete="street-address" hint={copy.billAddressHint} />}
    </div>
    <div className="form-actions"><SaveButton pending={action.pending} locale={locale} label={bill ? copy.saveBill : copy.addBill} /></div>
    <NoticeLine notice={action.notice} />
  </form>;
}

function BillRow({ locale, property, bill, today }: { locale: Locale; property: PropertyRow; bill: BillDto; today: string }) {
  const copy = propertyCopy[locale];
  const shared = cashFlowCopy[locale];
  const action = usePropertyAction(locale);
  const { confirm, dialog } = useConfirm(shared.cancel);
  const edit = useFormModal(locale, `${copy.editBill} · ${bill.provider}`, (saved) => <BillForm locale={locale} property={property} bill={bill} today={today} onSaved={saved} />);
  return <li className="property-charge bill-row">
    <div className="property-line">
      <span className="bill-title"><strong>{bill.provider}</strong> · {copy.billTypes[bill.type]}</span>
      <span className="amount">{euros(bill.totalCents, locale)}</span>
    </div>
    <p className="bill-meta">
      {copy.period} {formatDate(bill.periodStart, locale)} – {formatDate(bill.periodEnd, locale)}
      {bill.rawMaterialCents !== null && <> · {copy.rawMaterialShort} <span className="amount">{euros(bill.rawMaterialCents, locale)}</span></>}
    </p>
    <div className="property-actions">
      <button className="button button-quiet" type="button" aria-haspopup="dialog" onClick={edit.show}>{copy.editBill}</button>
      {/* A payment linked before the history-only phase blocks deletion: it can only be removed. */}
      {bill.payment
        ? <button className="button button-quiet" type="button" disabled={action.pending}
          onClick={() => action.run(() => propertyCall("DELETE", `/bills/${bill.id}/payment`), copy.billUnlinked)}>{copy.unlinkPayment}</button>
        : <button className="button button-quiet" type="button" disabled={action.pending}
          onClick={async () => { if (await confirm(copy.deleteBillConfirm, copy.deleteBill, true)) await action.run(() => propertyCall("DELETE", `/bills/${bill.id}`), copy.billRemoved); }}>
          {copy.deleteBill}</button>}
    </div>
    {edit.view}
    <NoticeLine notice={action.notice} />
    {dialog}
  </li>;
}

/** Bill history of one property: yearly totals by utility as a stacked chart, then the selected year's bills. Not linked to movements. */
export function BillHistory({ locale, property, bills, year, today }: { locale: Locale; property: PropertyRow; bills: BillDto[]; year: number; today: string }) {
  const copy = propertyCopy[locale];
  const years = billYears(bills, year);
  const selected = years.find((row) => row.year === year);
  const previous = years.find((row) => row.year === year - 1);
  const types = BILL_TYPES.filter((type) => bills.some((bill) => bill.type === type));
  const list = useCappedList(locale, bills.filter((bill) => bill.periodEnd.startsWith(`${year}-`)));
  const data = years.map((row) => ({ ...row, label: String(row.year) }));
  const amount = (value: unknown) => formatEuros(Number(value), locale);
  return <PropertyBlock locale={locale} title={copy.billsTitle} hint={copy.billsHint} addLabel={copy.addBill}
    form={(saved) => <BillForm locale={locale} property={property} today={today} onSaved={saved} />}>
    {!bills.length ? <p className="empty-inline">{copy.noBillsYet}</p> : <>
      <dl className="property-metrics bill-metrics">
        <div><dt>{copy.billsYearTotal} · {year}</dt><dd className="amount cost-strong">{euros(selected?.total ?? 0, locale)}</dd></div>
        {types.map((type) => <div key={type}>
          <dt><span className="bill-swatch" style={{ background: typeColor[type] }} aria-hidden="true" />{copy.billTypes[type]}</dt>
          <dd className="amount">{euros(selected?.[type] ?? 0, locale)}</dd>
        </div>)}
        {previous && <div><dt>{copy.billsPreviousYear} · {year - 1}</dt><dd className="amount">{euros(previous.total, locale)}</dd></div>}
      </dl>
      <div role="img" aria-label={[copy.billsTitle, ...years.map((row) => `${row.year} ${amount(row.total)}`)].join(", ")}>
        <BarChart data={data} xDataKey="label" aspectRatio="auto" className="statement-chart" stacked stackGap={2} animationDuration={0}
          barGap={data.length < 3 ? 0.6 : 0.35} margin={{ top: 16, right: 8, bottom: 28, left: 8 }}>
          <Grid horizontal numTicksRows={4} />
          {types.map((type) => <Bar key={type} dataKey={type} fill={typeColor[type]} lineCap={3} />)}
          <BarXAxis maxLabels={{ base: 4, sm: 7, lg: 10 }} />
          <ChartTooltip rows={(point) => [
            ...types.map((type) => ({ color: typeColor[type], label: copy.billTypes[type], value: amount(point[type]) })),
            { color: "transparent", label: copy.billsYearTotal, value: amount(point.total) },
          ]} />
        </BarChart>
      </div>
      {list.shown.length === 0 ? <p className="empty-inline">{copy.noBills}</p> : <ul className="rows">
        {list.shown.map((bill) => <BillRow key={bill.id} locale={locale} property={property} bill={bill} today={today} />)}
      </ul>}
      {list.toggle}
    </>}
  </PropertyBlock>;
}
