import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { UnavailableNotice } from "@/components/auth/auth-shell";
import { apiCopy } from "@/components/profile/api-copy";
import { ApiRequests } from "@/components/profile/api-requests";
import { apiParams, parseApiQuery } from "@/server/automation/query";
import { listRequests } from "@/server/automation/requests";
import { apiEnabled, listTokens } from "@/server/automation/tokens";
import { readPageUser } from "@/server/auth/page-access";
import { isLocale } from "@/server/locale";
import "@/components/profile/profile.css";
import "@/components/profile/api.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const PATH = "/profile/settings/api/requests";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: `${apiCopy[locale].requestsTitle} | getstead`, robots: { index: false } };
}

/** The full API request log: search, filters and short pages. */
export default async function ApiRequestsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const user = await readPageUser(locale, { shared: true });
  if (user.status === "anonymous") redirect(`/${locale}/login`);
  if (user.status === "unavailable") return <UnavailableNotice locale={locale} path={PATH} />;
  if (user.profile.admin) redirect(`/${locale}/profile/settings`);

  const query = parseApiQuery(await searchParams);
  let data;
  try {
    const enabled = await apiEnabled(user.userId);
    data = enabled && await Promise.all([listTokens(user.userId), listRequests(user.userId, query)]);
  } catch {
    return <UnavailableNotice locale={locale} path={PATH} />;
  }
  if (!data) redirect(`/${locale}/profile/settings`);
  const [tokens, list] = data;
  const search = apiParams(query).toString();
  const text = apiCopy[locale];
  return <AppShell locale={locale} current="profile" routePath={PATH} query={search ? `?${search}` : ""}
    title={text.requestsTitle} subtitle={text.requestsIntro} profile={user.profile}
    action={<Link className="button button-quiet" href={`/${locale}/profile/settings/api`}>{text.backToApi}</Link>}>
    <ApiRequests locale={locale} query={query} tokens={tokens} list={list} />
  </AppShell>;
}
