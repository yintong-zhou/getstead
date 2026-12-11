"use client";

import type { CategoryDto } from "@/server/cash-flow/catalog";
import type { MonthFlow } from "@/server/cash-flow/calc";
import { formatEuros, type Locale } from "@/server/locale";
import { SankeyChart, SankeyLink, SankeyNode, SankeyTooltip, type SankeyLinkDatum, type SankeyNodeDatum } from "@/components/charts/sankey";
import { useAmountsHidden } from "../amount-visibility";
import { cashFlowCopy } from "./copy";
import { movementsCopy } from "./movements-copy";

type FlowNode = SankeyNodeDatum & { color: string };

/** Category colours cycle through the chart palette; the fixed nodes use the money colours. */
const palette = ["var(--chart-1)", "var(--chart-3)", "var(--chart-4)", "var(--chart-2)", "var(--chart-5)", "var(--muted)"];

/** Builds the Sankey graph: income (and any shortfall) -> spending -> categories, plus savings. Values are integer cents. */
function graphOf(flow: MonthFlow, categories: CategoryDto[], locale: Locale) {
  const copy = cashFlowCopy[locale];
  const extra = movementsCopy[locale];
  const nodes: FlowNode[] = [];
  const links: SankeyLinkDatum[] = [];
  const add = (name: string, color: string, category: FlowNode["category"]) => nodes.push({ name, color, category }) - 1;
  const income = add(copy.income, "var(--muted)", "source");
  const shortfall = flow.shortfallCents > 0 ? add(extra.flowShortfall, "var(--negative)", "source") : null;
  const spending = add(copy.expenses, "var(--negative)", "landing");
  links.push({ source: income, target: spending, value: Math.min(flow.incomeCents, flow.spentCents) });
  if (shortfall !== null) links.push({ source: shortfall, target: spending, value: flow.shortfallCents });
  if (flow.savingsCents > 0) links.push({ source: income, target: add(extra.flowSavings, "var(--positive)", "outcome"), value: flow.savingsCents });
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
    links.push({ source: spending, target: add(name, palette[index % palette.length], "outcome"), value: part.cents });
  });
  return { nodes, links };
}

/** Where the month's income went: a Sankey of income, spending per category and savings. */
export function FlowReport({ locale, flow, categories }: { locale: Locale; flow: MonthFlow; categories: CategoryDto[] }) {
  const extra = movementsCopy[locale];
  const hidden = useAmountsHidden();
  const money = (cents: number) => formatEuros(cents, locale);
  const empty = flow.incomeCents <= 0 && flow.spentCents <= 0;
  const summary = hidden ? extra.flowHidden : extra.flowSummary(money(flow.incomeCents), money(flow.spentCents));
  return (
    <section className="card flow-report" aria-labelledby="flow-title">
      <h2 id="flow-title">{extra.flowTitle}</h2>
      <p className="hint">{extra.flowHint}</p>
      {empty || hidden ? <p className="empty-inline">{empty ? extra.flowEmpty : extra.flowHidden}</p> : (
        <div className="overflow-x-auto" role="img" aria-label={summary}>
          <SankeyChart data={graphOf(flow, categories, locale)} className="min-h-[440px] min-w-[760px]" aspectRatio="2 / 1" margin={{ top: 24, right: 200, bottom: 32, left: 100 }} nodeWidth={10} nodePadding={38}>
            <SankeyLink getNodeColor={(node) => (node as unknown as FlowNode).color} />
            <SankeyNode formatValue={money} getNodeColor={(node) => (node as unknown as FlowNode).color} />
            <SankeyTooltip formatValue={money} />
          </SankeyChart>
        </div>
      )}
    </section>
  );
}
