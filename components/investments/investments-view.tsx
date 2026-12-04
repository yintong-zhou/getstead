"use client";

import Link from "next/link";
import { useState } from "react";
import type { AccountDto } from "@/server/cash-flow/catalog";
import type { PensionDto } from "@/server/net-worth/service";
import { netWorthCopy } from "../net-worth/copy";
import type { InstrumentDto, PortfolioData, TransactionDto } from "@/server/investments/service";
import { formatEuros, localeTags, type Locale } from "@/server/locale";
import { cashFlowCopy } from "../cash-flow/copy";
import { investmentsCopy } from "./copy";
import { formatDecimal, formatHoldingDecimal, hasHoldingPrecision } from "./numbers";
import { Instruments, PriceHistory, Transactions, useInvestmentAction, investmentCall, type DeletePositionProps, type Quote } from "./forms";
import { NoticeLine } from "../cash-flow/use-action";
import { euros, signedText } from "@/components/euros";
import { Icon } from "@/components/icon";
import { TrendCard } from "@/components/trend-card";
import { MarketRefresh } from "@/components/market-refresh";
import { PieCenter } from "@/components/charts/pie-center";
import { PieChart } from "@/components/charts/pie-chart";
import { PieSlice } from "@/components/charts/pie-slice";
import "./investments.css";

type ViewProps = {
  locale: Locale;
  data: PortfolioData;
  accounts: AccountDto[];
  instruments: InstrumentDto[];
  transactions: TransactionDto[];
  quotes: Quote[];
  pensions: PensionDto[];
  marketEnabled: boolean;
};

function Gain({ cents, locale }: { cents: number; locale: Locale }) {
  const tone = cents > 0 ? "positive" : cents < 0 ? "negative" : "";
  return <span className={`amount ${tone}`}>{euros(cents, locale, { showPlus: true })}</span>;
}

function Allocation({ locale, allocation, holdings }: { locale: Locale; allocation: PortfolioData["allocation"]; holdings: PortfolioData["holdings"] }) {
  const copy = investmentsCopy[locale];
  const [advanced, setAdvanced] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const percentages = new Intl.NumberFormat(localeTags[locale], { style: "percent", maximumFractionDigits: advanced ? 2 : 1 });
  const palette = ["#2f6de1", "#0b9e8d", "#e57716", "#b245a5", "#b54849", "#769a25", "#8455cf", "#0086a8", "#c25d78", "#a17522", "#5368a8", "#52865d"];
  const entries = advanced
    ? holdings.map((holding, index) => ({ id: holding.instrumentId, label: holding.name, value: holding.valueCents, color: index < palette.length ? palette[index] : `hsl(${(225 + index * 137.508) % 360} 75% ${index % 2 ? 40 : 65}%)` }))
    : allocation.map(({ kind, valueCents }) => ({ id: kind, label: copy.kinds[kind], value: valueCents, color: `var(--allocation-${kind.toLowerCase().replaceAll("_", "-")}, var(--chart-1))` }));
  const slices = entries.filter(({ value }) => value > 0);
  const sliceIndexes = new Map(slices.map((slice, index) => [slice.id, index]));
  const total = entries.reduce((sum, { value }) => sum + value, 0);
  return <section className="card investment-allocation" aria-labelledby="investment-allocation-title">
    <div className="card-head investment-allocation-head">
      <h2 id="investment-allocation-title">{copy.allocation}</h2>
      {allocation.length > 0 && <button className="button button-quiet" type="button" aria-pressed={advanced}
        aria-label={copy.advancedAllocation} title={copy.advancedAllocation} onClick={() => { setAdvanced(!advanced); setHoveredIndex(null); }}>
        <Icon name="budget" size={18} />
      </button>}
    </div>
    {allocation.length === 0 ? <p className="empty-inline">{copy.noAllocation}</p> : <>
      <div className="allocation-donut" role="img" aria-label={`${copy.allocation}: ${slices.map(({ label, value }) => `${label} ${percentages.format(value / total)}`).join(", ")}`}>
        <PieChart key={advanced ? "advanced" : "summary"} data={slices} size={176} innerRadius={60} padAngle={advanced ? 0 : 0.03} cornerRadius={advanced ? 0 : 4} hoverOffset={6}
          hoveredIndex={hoveredIndex} onHoverChange={setHoveredIndex} enterStaggerScale={advanced ? 0 : 1}>
          {slices.map((slice, index) => <PieSlice key={slice.id} index={index} />)}
          <PieCenter defaultLabel={copy.allocation}>
            {({ value, label }) => <span className="allocation-center"><strong className="amount">{euros(value, locale, { wholeEuros: true })}</strong><small>{label}</small></span>}
          </PieCenter>
        </PieChart>
      </div>
      <ul className="allocations">
        {entries.map(({ id, label, value, color }) => {
          const sliceIndex = sliceIndexes.get(id) ?? -1;
          const description = <><i style={{ background: color }} aria-hidden="true" />{label} {"\u00b7"} {percentages.format(total > 0 ? value / total : 0)}</>;
          return <li key={id} className={hoveredIndex !== null && hoveredIndex === sliceIndex ? "allocation-active" : undefined}>
            {advanced && sliceIndex >= 0 ? <button className="allocation-position" type="button"
              onMouseEnter={() => setHoveredIndex(sliceIndex)} onMouseLeave={() => setHoveredIndex(null)}
              onFocus={() => setHoveredIndex(sliceIndex)} onBlur={() => setHoveredIndex(null)}>{description}</button> : <span>{description}</span>}
            <span className="amount">{euros(value, locale)}</span>
          </li>;
        })}
      </ul>
    </>}
  </section>;
}

function Holdings({ locale, data, instruments }: Pick<ViewProps, "locale" | "data" | "instruments">) {
  const copy = investmentsCopy[locale];
  const shared = cashFlowCopy[locale];
  const [expanded, setExpanded] = useState(false);
  const byId = new Map(instruments.map((instrument) => [instrument.id, instrument]));
  const fields = [copy.quantity, copy.averageCost, copy.currentUnitPrice, copy.marketValue, copy.gain];
  const dates = new Intl.DateTimeFormat(localeTags[locale], { dateStyle: "medium", timeZone: "UTC" });
  const rates = new Intl.NumberFormat(localeTags[locale], { style: "percent", maximumFractionDigits: 2, signDisplay: "exceptZero" });
  const canExpand = data.holdings.some((holding) =>
    hasHoldingPrecision(holding.quantity, false) || hasHoldingPrecision(holding.averageCost, true)
    || (!holding.noPrice && hasHoldingPrecision(holding.unitPrice, true)));

  return <section className="card" aria-labelledby="investments-holdings-title">
    <div className="card-head">
      <h2 id="investments-holdings-title">{copy.holdings}</h2>
      {canExpand && <button className="button button-quiet" type="button" aria-controls="investment-holdings"
        onClick={() => setExpanded(!expanded)}>{expanded ? copy.hideDecimals : copy.showDecimals}</button>}
    </div>
    {data.holdings.some((holding) => holding.noPrice) && <p className="hint investment-note">{copy.noPriceHint}</p>}
    {data.holdings.length === 0 ? <p className="empty-inline">{copy.noHoldings}</p> : (
      <table id="investment-holdings" className="investment-holdings" role="table" aria-labelledby="investments-holdings-title">
        <thead role="rowgroup">
          <tr role="row">
            {[copy.instrument, ...fields].map((label) => <th key={label} role="columnheader" scope="col">{label}</th>)}
          </tr>
        </thead>
        {data.holdings.map((holding) => {
          const instrument = byId.get(holding.instrumentId);
          const tone = holding.gainCents > 0 ? "positive" : holding.gainCents < 0 ? "negative" : "";
          const cells = [
            formatHoldingDecimal(holding.quantity, locale, false, expanded),
            formatHoldingDecimal(holding.averageCost, locale, true, expanded),
            holding.priceAsOf ? <>
              {formatHoldingDecimal(holding.unitPrice, locale, true, expanded)}
              <span className="hint holding-kind">
                {holding.priceSource === "MARKET" ? copy.marketPrice : copy.manualPrice}
                {" · "}<time dateTime={holding.priceAsOf}>{dates.format(new Date(holding.priceAsOf))}</time>
              </span>
            </> : <span className="hint">{instrument?.market ? copy.marketPricePending : "—"}</span>,
            formatEuros(holding.valueCents, locale),
            <>
              <Gain cents={holding.gainCents} locale={locale} />
              {holding.gainRate !== null && <span className={`holding-rate ${tone}`}>{signedText(rates.format(Number(holding.gainRate)))}</span>}
            </>,
          ];
          return <tbody key={holding.instrumentId} role="rowgroup">
            <tr role="row">
              <th role="rowheader" scope="row">
                {holding.name}{instrument?.archived && <span className="badge">{shared.archivedSuffix}</span>}
                <span className="hint holding-kind">{[copy.kinds[holding.kind], instrument?.symbol].filter(Boolean).join(" · ")}</span>
              </th>
              {cells.map((cell, index) => <td key={fields[index]} role="cell">
                <span className="holding-label hint" aria-hidden="true">{fields[index]}</span>
                <span className="amount">{cell}</span>
              </td>)}
            </tr>
          </tbody>;
        })}
      </table>
    )}
  </section>;
}

function Performance({ locale, data }: Pick<ViewProps, "locale" | "data">) {
  const copy = investmentsCopy[locale];
  return <>
    <div className="investment-split">
      <section className="card" aria-labelledby="investments-income-title">
        <h2 id="investments-income-title">{copy.income}</h2>
        <p className="hint investment-note">{copy.incomePeriod(data.today.slice(0, 4))}</p>
        <dl className="investment-metrics">
          <div><dt>{copy.gross}</dt><dd className="amount">{euros(data.income.grossCents, locale)}</dd></div>
          <div><dt>{copy.net}</dt><dd className="amount">{euros(data.income.netCents, locale)}</dd></div>
        </dl>
        <p className="hint investment-note">{copy.estimate}</p>
      </section>
      <section className="card" aria-labelledby="investments-realised-title">
        <h2 id="investments-realised-title">{copy.realised}</h2>
        {data.realisedByYear.length === 0 ? <p className="empty-inline">{copy.noRealised}</p> :
          <dl className="investment-yearly">{data.realisedByYear.map(({ year, gainCents }) => <div key={year}>
            <dt>{year}</dt><dd><Gain cents={gainCents} locale={locale} /></dd>
          </div>)}</dl>}
        <p className="hint investment-note">{copy.estimate}</p>
      </section>
    </div>
    <section className="card" aria-labelledby="investments-tax-title">
      <h2 id="investments-tax-title">{copy.tax}</h2>
      <p className="hint investment-note">{copy.estimate} {copy.taxRule}</p>
      {data.tax.length === 0 ? <p className="empty-inline">{copy.noRealised}</p> : <ul className="rows">
        {data.tax.map(({ year, taxClass, gainCents, lossCents, taxCents }) => (
          <li className="investment-item" key={`${year}-${taxClass}`}>
            <h3>{year} · {copy.taxClasses[taxClass]}</h3>
            <dl className="investment-metrics">
              <div><dt>{copy.taxableGains}</dt><dd><Gain cents={gainCents} locale={locale} /></dd></div>
              <div><dt>{copy.taxableLosses}</dt><dd><Gain cents={-lossCents} locale={locale} /></dd></div>
              <div><dt>{copy.taxAmount}</dt><dd className="amount">{euros(taxCents, locale)}</dd></div>
            </dl>
          </li>
        ))}
      </ul>}
    </section>
  </>;
}

/** Pension funds sit apart from the portfolio: a balance from dated checks, never holdings, performance or tax. */
function Pensions({ locale, pensions }: { locale: Locale; pensions: PensionDto[] }) {
  const copy = investmentsCopy[locale];
  const shared = cashFlowCopy[locale];
  const worth = netWorthCopy[locale];
  return <section className="card" aria-labelledby="investments-pensions-title">
    <h2 id="investments-pensions-title">{copy.pensions}</h2>
    <p className="hint investment-note">{copy.pensionsHint}</p>
    <ul className="rows">{pensions.map((pension) => (
      <li className="manage-row" key={pension.id}>
        <div className="row-text">
          <p>{pension.name}{pension.archived && <span className="badge">{shared.archivedSuffix}</span>}</p>
          <span>{shared.accountTypes[pension.type]} · {pension.lastCheckDate ? `${worth.lastCheck}: ${pension.lastCheckDate}` : worth.noCheck}</span>
        </div>
        <span className="amount">{euros(pension.balanceCents, locale)}</span>
      </li>
    ))}</ul>
    <p><Link className="text-link" href={`/${locale}/net-worth`}>{copy.recordPension}</Link></p>
  </section>;
}

export function InvestmentsView({ locale, data, accounts, instruments, transactions, quotes, pensions, marketEnabled }: ViewProps) {
  const copy = investmentsCopy[locale];
  const open = new Set(data.holdings.map(({ instrumentId }) => instrumentId));
  const marketTargets = instruments.filter(({ id, archived, market }) => open.has(id) && !archived && market)
    .map(({ id, market }) => [id, market?.symbol, market?.currency].join(":")).sort().join(",");
  // The notice stays visible after the instrument row unmounts.
  const action = useInvestmentAction(locale);
  const counts: DeletePositionProps["counts"] = new Map();
  for (const { id, marketQuoteCount, transactionCount } of instruments) counts.set(id, { transactions: transactionCount, quotes: marketQuoteCount });
  for (const { instrumentId } of quotes) counts.set(instrumentId, { transactions: counts.get(instrumentId)?.transactions ?? 0, quotes: (counts.get(instrumentId)?.quotes ?? 0) + 1 });
  const position = { counts, pending: action.pending,
    onDelete: (id: string) => { void action.run(() => investmentCall("DELETE", `/instruments/${id}`), copy.positionDeleted); } };

  return <div className="stack stack-fluid investment-view">
    {/* The automatic refresh stays silent and reruns when the linked listings change; the Sync button reports what happened. */}
    {marketEnabled && marketTargets && <MarketRefresh key={marketTargets} />}
    <NoticeLine notice={action.notice} />
    {data.trend && <TrendCard locale={locale} title={copy.value} note={copy.trendNote} today={data.today} trend={data.trend}
      action={marketEnabled && marketTargets ? <button type="button" className="button button-quiet" aria-label={copy.syncPrices} title={copy.syncPrices} disabled={action.pending} aria-busy={action.pending}
        onClick={() => { void action.run(() => investmentCall<{ changed: boolean; unavailable: number }>("POST", "/quotes/refresh"),
          ({ changed, unavailable }) => changed ? { kind: "ok", text: copy.syncUpdated }
            : unavailable ? { kind: "warn", text: copy.syncUnavailable } : { kind: "ok", text: copy.syncCurrent }); }}>
        <Icon name="sync" size={18} />
      </button> : undefined} />}
    <Allocation locale={locale} allocation={data.allocation} holdings={data.holdings} />
    <Holdings locale={locale} data={data} instruments={instruments} />
    {pensions.length > 0 && <Pensions locale={locale} pensions={pensions} />}
    <Performance locale={locale} data={data} />
    <Transactions locale={locale} today={data.today} accounts={accounts} instruments={instruments} transactions={transactions} />
    <Instruments locale={locale} instruments={instruments} marketEnabled={marketEnabled} {...position} />
    <PriceHistory locale={locale} today={data.today} instruments={instruments} quotes={quotes} displayPrice={(value) => formatDecimal(value, locale, true)} />
  </div>;
}
