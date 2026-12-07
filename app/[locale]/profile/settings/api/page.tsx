import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { UnavailableNotice } from "@/components/auth/auth-shell";
import { apiCopy } from "@/components/profile/api-copy";
import { ApiDashboard } from "@/components/profile/api-dashboard";
import { recentRequests, requestStats } from "@/server/automation/requests";
import { apiEnabled, listTokens } from "@/server/automation/tokens";
import { appOrigin } from "@/server/auth/config";
import { readPageUser } from "@/server/auth/page-access";
import { isLocale } from "@/server/locale";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };
const PATH = "/profile/settings/api";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: `${apiCopy[locale].title} | getstead`, robots: { index: false } };
}

export default async function ApiPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const user = await readPageUser(locale, { shared: true });
  if (user.status === "anonymous") redirect(`/${locale}/login`);
  if (user.status === "unavailable") return <UnavailableNotice locale={locale} path={PATH} />;
  // Admin accounts hold no finance data and cannot hold tokens.
  if (user.profile.admin) redirect(`/${locale}/profile/settings`);

  let data;
  try {
    const enabled = await apiEnabled(user.userId);
    data = enabled && await Promise.all([listTokens(user.userId), requestStats(user.userId), recentRequests(user.userId)]);
  } catch {
    return <UnavailableNotice locale={locale} path={PATH} />;
  }
  // The page exists only while the API switch is on; Settings is where it is turned on.
  if (!data) redirect(`/${locale}/profile/settings`);
  const [tokens, stats, recent] = data;
  const text = apiCopy[locale];
  return <AppShell locale={locale} current="profile" routePath={PATH} title={text.title} subtitle={text.intro} profile={user.profile}>
    <ApiDashboard locale={locale} origin={appOrigin().origin} tokens={tokens} stats={stats} recent={recent} />
  </AppShell>;
}
