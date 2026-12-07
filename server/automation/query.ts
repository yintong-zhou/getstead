// URL state of the API request log (pure, so it can be unit tested and shared by server and client).
// Every value read from the URL is sanitised here, before it reaches the server.

export const API_ROUTES = ["all", "catalog", "movements"] as const;
export const API_OUTCOMES = ["all", "ok", "duplicate", "refused", "limited", "error"] as const;
export type ApiRouteFilter = (typeof API_ROUTES)[number];
export type ApiOutcome = Exclude<(typeof API_OUTCOMES)[number], "all">;
/** `q`: free text matched against token names, error codes and status codes (descriptions are encrypted, so not searchable). */
export type ApiQuery = { q: string; token: string; route: ApiRouteFilter; outcome: (typeof API_OUTCOMES)[number]; from: string; to: string; page: number };

type Raw = Record<string, string | string[] | undefined>;

const text = (raw: Raw, name: string) => (typeof raw[name] === "string" ? raw[name] : "");
const day = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : "");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseApiQuery(raw: Raw): ApiQuery {
  const page = text(raw, "page");
  const token = text(raw, "token");
  return {
    q: text(raw, "q").trim().slice(0, 40),
    token: UUID.test(token) ? token.toLowerCase() : "",
    route: API_ROUTES.find((value) => value === text(raw, "route")) ?? "all",
    outcome: API_OUTCOMES.find((value) => value === text(raw, "outcome")) ?? "all",
    from: day(text(raw, "from")),
    to: day(text(raw, "to")),
    page: /^\d{1,6}$/.test(page) && Number(page) >= 1 && Number(page) <= 100_000 ? Number(page) : 1,
  };
}

/** Link query for a log state; defaults are omitted. `page: false` drops paging (the CSV export). */
export function apiParams(query: Partial<ApiQuery>, { page = true } = {}) {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.token) params.set("token", query.token);
  if (query.route && query.route !== "all") params.set("route", query.route);
  if (query.outcome && query.outcome !== "all") params.set("outcome", query.outcome);
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (page && query.page && query.page > 1) params.set("page", String(query.page));
  return params;
}

const withQuery = (path: string, params: URLSearchParams) => (params.size ? `${path}?${params}` : path);

/** The request log page. Changing any filter must pass `page: 1` (or omit it) to reset paging. */
export const apiHref = (locale: string, query: Partial<ApiQuery>) => withQuery(`/${locale}/profile/settings/api/requests`, apiParams(query));
export const apiExportHref = (query: Partial<ApiQuery>) => withQuery("/api/cash-flow/automation-requests/export", apiParams(query, { page: false }));

/** The outcome class of a logged request. Duplicates answer 201 but are told apart by their code. */
export function outcomeOf(status: number, code: string | null): ApiOutcome {
  if (status === 429) return "limited";
  if (status >= 500) return "error";
  if (status >= 400) return "refused";
  return code === "duplicate" ? "duplicate" : "ok";
}
