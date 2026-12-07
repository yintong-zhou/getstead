"use client";

import Link from "next/link";
import { formatEuros, localeTags, type Locale } from "@/server/locale";
import { API_OUTCOMES, API_ROUTES, apiExportHref, apiHref, type ApiOutcome, type ApiQuery } from "@/server/automation/query";
import type { RequestDto, RequestPage } from "@/server/automation/requests";
import type { TokenDto } from "@/server/automation/tokens";
import { useAmountsHidden } from "../amount-visibility";
import { call } from "../cash-flow/api";
import { cashFlowCopy } from "../cash-flow/copy";
import { Pager } from "../cash-flow/movements-view";
import { NoticeLine, useAction } from "../cash-flow/use-action";
import { useConfirm } from "../confirm-dialog";
import { DateField } from "../date-field";
import { privateAmount } from "../money";
import { Select } from "../select";
import { apiCopy } from "./api-copy";
import { profileCopy } from "./copy";

const BADGE: Record<ApiOutcome, string> = {
  ok: "badge-green", duplicate: "badge-blue", refused: "badge-amber", limited: "badge-amber", error: "badge-red",
};

type Props = { locale: Locale; query: ApiQuery; tokens: TokenDto[]; list: RequestPage };

/** The request log page (profile/settings/api/requests): search, filters and 20 rows a page. Filters live in the URL through a plain GET form. */
export function ApiRequests({ locale, query, tokens, list }: Props) {
  const text = apiCopy[locale];
  const cash = cashFlowCopy[locale];
  const hidden = useAmountsHidden();
  const action = useAction(locale);
  const { confirm, dialog } = useConfirm(profileCopy[locale].cancel);
  const when = new Intl.DateTimeFormat(localeTags[locale], { dateStyle: "medium", timeStyle: "medium", timeZone: "Europe/Rome" });
  const filtered = Boolean(query.q || query.token || query.route !== "all" || query.outcome !== "all" || query.from || query.to);
  const routeKey = (route: string) => route.split("/").at(-1) ?? route;

  async function undo(movement: NonNullable<RequestDto["movement"]>) {
    if (!await confirm(text.confirmUndo(movement.description), text.undo, true)) return;
    await action.run(() => call("PATCH", `/movements/${movement.id}`, { voided: true }), text.undone);
  }

  return <div className="stack api-log-page">
    <section className="card api-log-filters" aria-labelledby="api-filters-title">
    <h2 id="api-filters-title">{cash.filters}</h2>
    <form className="filters api-filters" method="get" action={`/${locale}/profile/settings/api/requests`}>
      <div className="form-field api-search">
        <label htmlFor="api-q">{text.search}</label>
        <input className="field" id="api-q" name="q" type="search" defaultValue={query.q} maxLength={40} aria-describedby="api-q-hint" />
        <p className="profile-hint" id="api-q-hint">{text.searchHint}</p>
      </div>
      <div className="form-field">
        <label htmlFor="api-token">{text.filterToken}</label>
        <Select id="api-token" name="token" defaultValue={query.token} options={[
          { value: "", label: text.allTokens }, ...tokens.map((token) => ({ value: token.id, label: token.label })),
        ]} />
      </div>
      <div className="form-field">
        <label htmlFor="api-route">{text.filterRoute}</label>
        <Select id="api-route" name="route" defaultValue={query.route} options={API_ROUTES.map((value) => ({
          value, label: value === "all" ? text.all : text.routes[value],
        }))} />
      </div>
      <div className="form-field">
        <label htmlFor="api-outcome">{text.filterOutcome}</label>
        <Select id="api-outcome" name="outcome" defaultValue={query.outcome} options={API_OUTCOMES.map((value) => ({
          value, label: value === "all" ? text.all : text.outcomes[value],
        }))} />
      </div>
      <div className="form-field">
        <label htmlFor="api-from">{text.from}</label>
        <DateField locale={locale} id="api-from" name="from" type="date" defaultValue={query.from} />
      </div>
      <div className="form-field">
        <label htmlFor="api-to">{text.to}</label>
        <DateField locale={locale} id="api-to" name="to" type="date" defaultValue={query.to} />
      </div>
      <div className="form-field api-filters-submit"><button className="button">{text.apply}</button></div>
    </form>
    {filtered && <Link className="text-link" href={apiHref(locale, {})}>{text.reset}</Link>}
    </section>

    <section className="card api-log" aria-labelledby="api-log-title">
    <div className="card-head">
      <div>
        <h2 id="api-log-title">{text.logTitle}</h2>
        <p className="profile-hint" aria-live="polite">{text.totalCount(list.total)} · {text.pageOf(query.page, list.pages)}</p>
      </div>
      {list.total > 0 && <a className="button button-quiet" href={apiExportHref(query)} download>{text.exportCsv}</a>}
    </div>
    <p className="profile-hint">{text.logHint}</p>

    {list.requests.length === 0 ? <div className="empty-inline">
      <p>{query.page > 1 ? text.emptyPage : filtered ? text.noMatches : text.noRequests}</p>
      {query.page > 1 && <Link className="text-link" href={apiHref(locale, { ...query, page: 1 })}>{text.firstPage}</Link>}
    </div> : <div className="api-log-scroll" role="region" aria-labelledby="api-log-title" tabIndex={0}>
      <table className="api-log-table">
        <thead>
          <tr>
            <th scope="col">{text.when}</th>
            <th scope="col">{text.token}</th>
            <th scope="col">{text.request}</th>
            <th scope="col">{text.outcome}</th>
            <th scope="col" className="api-num">{text.time}</th>
            <th scope="col">{text.movement}</th>
          </tr>
        </thead>
        <tbody>
          {list.requests.map((row) => <tr key={row.id}>
            <td className="api-when"><time dateTime={row.createdAt}>{when.format(new Date(row.createdAt))}</time></td>
            <td className="api-token-cell">{row.tokenLabel}</td>
            <td className="api-request"><span className="api-method">{row.method}</span> {text.routeShort[routeKey(row.route)] ?? row.route}</td>
            <td className="api-outcome">
              <span className={`badge ${BADGE[row.outcome]}`}>{text.outcomes[row.outcome]}</span>
              <span className="api-code">{row.status}{/* The badge already names limits and duplicates; a refusal adds why. */}{row.code && row.outcome === "refused" ?` · ${text.codes[row.code] ?? row.code}` : ""}</span>
            </td>
            <td className="api-num amount">{row.durationMs} {text.ms}</td>
            <td className="api-movement-cell" data-empty={!row.movement || undefined}>{row.movement ? <div className="api-movement" data-voided={row.movement.voided || undefined}>
              <span className="api-movement-text">{row.movement.description}</span>
              <span className="amount">{privateAmount(formatEuros(row.movement.amountCents, locale), hidden)}</span>
              {row.movement.voided
                ? <span className="badge badge-amber">{text.voided}</span>
                : <button type="button" className="button button-quiet api-undo" disabled={action.pending} onClick={() => void undo(row.movement!)}>{text.undo}</button>}
            </div> : "—"}</td>
          </tr>)}
        </tbody>
      </table>
    </div>}
    <Pager copy={cash} title={text.logTitle} page={query.page} hasMore={list.hasMore} href={(page) => apiHref(locale, { ...query, page })} />
    </section>
    <NoticeLine notice={action.notice} />
    {dialog}
  </div>;
}

/** The API page shows only the latest few requests; the full log is its own page with search and paging. */
export function ApiRecent({ locale, requests, total }: { locale: Locale; requests: RequestDto[]; total: number }) {
  const text = apiCopy[locale];
  const when = new Intl.DateTimeFormat(localeTags[locale], { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Rome" });
  const routeKey = (route: string) => route.split("/").at(-1) ?? route;
  return <section className="card api-recent" aria-labelledby="api-recent-title">
    <div className="card-head">
      <h2 id="api-recent-title">{text.recentTitle}</h2>
      {requests.length > 0 && <Link className="button button-quiet" href={apiHref(locale, {})}>{text.viewAll}</Link>}
    </div>
    {requests.length === 0 ? <p className="profile-hint api-empty">{text.noRecent}</p> : <>
      <ul className="api-recent-list">
        {requests.map((row) => <li key={row.id}>
          <span className={`badge ${BADGE[row.outcome]}`}>{text.outcomes[row.outcome]}</span>
          <span className="api-recent-what">
            <strong>{row.movement?.description ?? text.routeShort[routeKey(row.route)] ?? row.route}</strong>
            <span>{row.tokenLabel} · <time dateTime={row.createdAt}>{when.format(new Date(row.createdAt))}</time></span>
          </span>
          <span className="amount api-recent-ms">{row.durationMs} {text.ms}</span>
        </li>)}
      </ul>
      <p className="profile-hint">{text.totalCount(total)} · {text.rangeNames[30]}</p>
    </>}
  </section>;
}
