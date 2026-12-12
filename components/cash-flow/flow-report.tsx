"use client";

import { useReducedMotion } from "motion/react";
import { useRef } from "react";
import type { CategoryDto } from "@/server/cash-flow/catalog";
import type { MonthFlow } from "@/server/cash-flow/calc";
import { formatEuros, type Locale } from "@/server/locale";
import { useElementSize } from "@/components/charts/chart-parent-size";
import { SankeyChart, SankeyLink, SankeyNode, SankeyTooltip, type SankeyLinkDatum, type SankeyNodeDatum } from "@/components/charts/sankey";
import { AmountVisibilityToggle, useAmountsHidden } from "../amount-visibility";
import { cashFlowCopy } from "./copy";
import { movementsCopy } from "./movements-copy";

type FlowNode = SankeyNodeDatum & { color: string; cents: number };

/** Colours for up to six named categories, uncategorized spending and Other. */
const palette = [
  "var(--chart-1)", "var(--chart-3)", "var(--chart-4)", "var(--chart-2)", "var(--chart-5)", "var(--muted)",
  "color-mix(in oklab, var(--chart-1) 55%, var(--chart-2))",
  "color-mix(in oklab, var(--chart-3) 55%, var(--chart-5))",
];

/** Builds the Sankey graph: income (and any shortfall) -> spending -> categories, plus savings. Values are integer cents. */
function graphOf(flow: MonthFlow, categories: CategoryDto[], locale: Locale) {
  const copy = cashFlowCopy[locale];
  const extra = movementsCopy[locale];
  const nodes: FlowNode[] = [];
  const links: SankeyLinkDatum[] = [];
  const add = (name: string, color: string, category: FlowNode["category"], cents: number) => nodes.push({ name, color, category, cents }) - 1;
  const income = add(copy.income, "var(--muted)", "source", flow.incomeCents);
  const shortfall = flow.shortfallCents > 0 ? add(extra.flowShortfall, "var(--negative)", "source", flow.shortfallCents) : null;
  const spending = add(copy.expenses, "var(--negative)", "landing", flow.spentCents);
  links.push({ source: income, target: spending, value: Math.min(flow.incomeCents, flow.spentCents) });
  if (shortfall !== null) links.push({ source: shortfall, target: spending, value: flow.shortfallCents });
  if (flow.savingsCents > 0) links.push({ source: income, target: add(extra.flowSavings, "var(--positive)", "outcome", flow.savingsCents), value: flow.savingsCents });
  const parts = [
    ...flow.categories.map((item) => ({ name: categories.find((category) => category.id === item.categoryId)?.name ?? copy.noCategory, cents: item.cents })),
    ...(flow.uncategorizedCents > 0 ? [{ name: copy.noCategory, cents: flow.uncategorizedCents }] : []),
    ...(flow.otherCents > 0 ? [{ name: extra.flowOther, cents: flow.otherCents }] : []),
  ];
  // Node names are the chart's keys: two categories with one name must not collapse into one.
  const seen = new Set(nodes.map((node) => node.name));
  parts.forEach((part, index) => {
    let name = part.name;
    while (seen.has(name)) name += "​";
    seen.add(name);
    links.push({ source: spending, target: add(name, palette[index % palette.length], "outcome", part.cents), value: part.cents });
  });
  return { nodes, links };
}

function nodeColor(node: SankeyNodeDatum) {
  return (node as FlowNode).color;
}

function FlowChart({ locale, flow, categories }: { locale: Locale; flow: MonthFlow; categories: CategoryDto[] }) {
  const chartRef = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(chartRef);
  const reduceMotion = useReducedMotion();
  const compact = width < 900;
  const data = graphOf(flow, categories, locale);
  const money = (cents: number) => formatEuros(cents, locale);
  const summary = movementsCopy[locale].flowSummary(money(flow.incomeCents), money(flow.spentCents));
  return (
    <div ref={chartRef}>
      <div className={compact ? undefined : "overflow-x-auto"} role="img" aria-label={summary}>
        <SankeyChart
          data={data}
          className={compact ? "h-[240px]" : "min-h-[440px]"}
          aspectRatio={compact ? "auto" : "2 / 1"}
          animationDuration={reduceMotion ? 0 : undefined}
          enterTransition={reduceMotion ? { duration: 0 } : undefined}
          margin={compact ? { top: 12, right: 4, bottom: 12, left: 4 } : { top: 24, right: 200, bottom: 32, left: 100 }}
          nodeWidth={compact ? 8 : 10}
          nodePadding={compact ? 16 : 38}
        >
          <SankeyLink getNodeColor={nodeColor} />
          <SankeyNode formatValue={money} getNodeColor={nodeColor} showLabels={!compact} />
          {!compact && <SankeyTooltip formatValue={money} />}
        </SankeyChart>
      </div>
      <dl className={compact ? "flow-report-legend" : "sr-only"}>
        {data.nodes.map(({ name, color, cents }) => (
          <div key={name}>
            <dt><span className="flow-report-swatch" style={{ backgroundColor: color }} aria-hidden="true" />{name}</dt>
            <dd>{money(cents)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Where the month's income went: a Sankey of income, spending per category and savings. */
export function FlowReport({ locale, flow, categories }: { locale: Locale; flow: MonthFlow; categories: CategoryDto[] }) {
  const extra = movementsCopy[locale];
  const hidden = useAmountsHidden();
  const empty = flow.incomeCents <= 0 && flow.spentCents <= 0;
  return (
    <section className="card flow-report" aria-labelledby="flow-title">
      <div className="card-head">
        <h2 id="flow-title">{extra.flowTitle}</h2>
        {!empty && <AmountVisibilityToggle locale={locale} />}
      </div>
      <p className="hint">{extra.flowHint}</p>
      {empty || hidden
        ? <p className="empty-inline">{empty ? extra.flowEmpty : extra.flowHidden}</p>
        : <FlowChart locale={locale} flow={flow} categories={categories} />}
    </section>
  );
}
