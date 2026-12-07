"use client";

import NumberFlow from "@number-flow/react";
import Link from "next/link";
import { useState } from "react";
import { Bar } from "@/components/charts/bar";
import { BarChart } from "@/components/charts/bar-chart";
import { BarXAxis } from "@/components/charts/bar-x-axis";
import { Grid } from "@/components/charts/grid";
import { PieCenter } from "@/components/charts/pie-center";
import { PieChart } from "@/components/charts/pie-chart";
import { PieSlice } from "@/components/charts/pie-slice";
import { ChartTooltip } from "@/components/charts/tooltip";
import { apiHref, type ApiOutcome } from "@/server/automation/query";
import type { RequestStats } from "@/server/automation/requests";
import { localeTags, type Locale } from "@/server/locale";
import { apiCopy } from "./api-copy";

const RANGES = [7, 30] as const;

/** The API page's one loud surface: the 30-day request count, four figures and requests per day. */
export function ApiOverview({ locale, stats }: { locale: Locale; stats: RequestStats }) {
  const text = apiCopy[locale];
  const tag = localeTags[locale];
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);
  const days = stats.days.slice(-range);
  const dayLabel = new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", timeZone: "UTC" });
  const data = days.map((day) => ({ label: dayLabel.format(new Date(`${day.date}T00:00:00Z`)), ok: day.ok, failed: day.failed }));
  const sum = (key: "ok" | "failed") => days.reduce((total, day) => total + day[key], 0);
  const { total, ok, created, duplicates, medianMs } = stats.totals;

  const figures = [
    { label: text.successRate, value: total ? <NumberFlow value={ok / total} locales={tag} format={{ style: "percent", maximumFractionDigits: 0 }} /> : "—" },
    { label: text.created, value: <NumberFlow value={created} locales={tag} /> },
    { label: text.duplicates, value: <NumberFlow value={duplicates} locales={tag} /> },
    { label: text.median, value: medianMs === null ? "—" : <NumberFlow value={medianMs} locales={tag} suffix={` ${text.ms}`} /> },
  ];

  return <section className="card hero api-hero" aria-labelledby="api-hero-title">
    <div className="api-hero-head">
      <div>
        <h2 id="api-hero-title" className="hero-label api-status"><span className="api-status-dot" aria-hidden="true" />{text.status}</h2>
        <p className="hero-amount amount"><NumberFlow value={total} locales={tag} /></p>
        <p className="hero-note">{text.requests30}</p>
      </div>
      <div className="trend-ranges" role="group" aria-label={text.period}>
        {RANGES.map((key) => <button key={key} type="button" aria-pressed={range === key} onClick={() => setRange(key)}>{text.ranges[key]}</button>)}
      </div>
    </div>
    <dl className="api-figures">
      {figures.map((figure) => <div key={figure.label}><dt>{figure.label}</dt><dd className="amount">{figure.value}</dd></div>)}
    </dl>
    <div className="api-hero-chart" role="img" aria-label={text.chartSummary(range, sum("ok"), sum("failed"))}>
      <BarChart data={data} xDataKey="label" aspectRatio="auto" className="api-bars" stacked stackGap={2} barGap={range === 7 ? 0.45 : 0.3}
        margin={{ top: 8, right: 4, bottom: 28, left: 4 }} revealSignature={String(range)}>
        <Grid horizontal numTicksRows={3} />
        <Bar dataKey="ok" fill="var(--api-ok)" lineCap={3} />
        <Bar dataKey="failed" fill="var(--warning)" lineCap={3} />
        <BarXAxis maxLabels={range === 7 ? 7 : 6} />
        <ChartTooltip rows={(point) => [
          { color: "var(--api-ok)", label: text.ok, value: String(point.ok) },
          { color: "var(--warning)", label: text.failed, value: String(point.failed) },
        ]} />
      </BarChart>
    </div>
  </section>;
}

const OUTCOME_COLOR: Record<ApiOutcome, string> = {
  ok: "var(--positive)", duplicate: "var(--chart-2)", refused: "var(--warning)", limited: "var(--chart-4)", error: "var(--negative)",
};

/** Requests by outcome over 30 days, as a donut with the total in the middle. */
export function ApiOutcomes({ locale, stats }: { locale: Locale; stats: RequestStats }) {
  const text = apiCopy[locale];
  const { total, ok, duplicates, refused, limited, errors } = stats.totals;
  const counts: Record<ApiOutcome, number> = { ok: ok - duplicates, duplicate: duplicates, refused, limited, error: errors };
  const slices = (Object.keys(counts) as ApiOutcome[]).filter((key) => counts[key] > 0)
    .map((key) => ({ key, label: text.outcomes[key], value: counts[key], color: OUTCOME_COLOR[key] }));
  const number = new Intl.NumberFormat(localeTags[locale]);

  return <section className="card api-outcomes" aria-labelledby="api-outcomes-title">
    <h2 id="api-outcomes-title">{text.outcomesTitle}</h2>
    {total === 0 ? <p className="profile-hint">{text.outcomesEmpty}</p> : <div className="api-outcomes-body">
      <div className="allocation-donut" role="img" aria-label={text.outcomesSummary(slices.map((slice) => `${slice.label} ${slice.value}`).join(", "))}>
        <PieChart data={slices} size={152} innerRadius={52} padAngle={0.03} cornerRadius={4} hoverOffset={6}>
          {slices.map((slice, index) => <PieSlice key={slice.key} index={index} />)}
          <PieCenter defaultLabel={text.total}>
            {({ value, label, isHovered }) => <span className="allocation-center">
              <strong className="amount">{number.format(isHovered ? value : total)}</strong>
              <small>{label}</small>
            </span>}
          </PieCenter>
        </PieChart>
      </div>
      <ul className="api-legend">
        {/* Each outcome opens the log filtered to it. */}
        {slices.map((slice) => <li key={slice.key}>
          <Link href={apiHref(locale, { outcome: slice.key })}>
            <span className="api-legend-swatch" style={{ background: slice.color }} aria-hidden="true" />
            <span>{slice.label}</span>
            <strong className="amount">{number.format(slice.value)}</strong>
          </Link>
        </li>)}
      </ul>
    </div>}
  </section>;
}
