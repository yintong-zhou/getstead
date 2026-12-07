import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { UnavailableNotice } from "@/components/auth/auth-shell";
import { AutomationGuide } from "@/components/profile/automation-guide";
import { profileCopy } from "@/components/profile/copy";
import { automationCatalog } from "@/server/automation/entry";
import { apiEnabled } from "@/server/automation/tokens";
import { appOrigin } from "@/server/auth/config";
import { readPageUser } from "@/server/auth/page-access";
import { isLocale } from "@/server/locale";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return { title: `${profileCopy[locale].automation.guideTitle} | getstead`, robots: { index: false } };
}

export default async function AutomationGuidePage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const user = await readPageUser(locale, { shared: true });
  if (user.status === "anonymous") redirect(`/${locale}/login`);
  if (user.status === "unavailable") return <UnavailableNotice locale={locale} path="/profile/settings/automation" />;
  // Admin accounts hold no finance data and cannot create tokens.
  if (user.profile.admin) redirect(`/${locale}/profile/settings`);
  let accounts: Record<string, string>;
  let enabled: boolean;
  try {
    [{ accounts }, enabled] = await Promise.all([automationCatalog(user.userId), apiEnabled(user.userId)]);
  } catch {
    return <UnavailableNotice locale={locale} path="/profile/settings/automation" />;
  }
  // The guide is for a working API: while the switch is off, Settings is where to turn it on.
  if (!enabled) redirect(`/${locale}/profile/settings`);
  const text = profileCopy[locale].automation;
  return <AppShell locale={locale} current="profile" routePath="/profile/settings/automation" title={text.guideTitle} subtitle={text.guideIntro} profile={user.profile}>
    <AutomationGuide locale={locale} accounts={accounts} origin={appOrigin().origin} />
  </AppShell>;
}
