import Link from "next/link";
import type { Locale } from "@/server/locale";
import { apiCopy } from "./api-copy";
import { ApiSwitch } from "./api-switch";
import { profileCopy } from "./copy";

/** The Settings card: the API switch and, while it is on, the way into the API page and the guide. */
export function AutomationSettings({ locale, enabled, activeTokens }: { locale: Locale; enabled: boolean; activeTokens: number }) {
  const text = profileCopy[locale].automation;
  const api = apiCopy[locale];
  return <section className="card profile-card" aria-labelledby="automation-title">
    <h2 id="automation-title">{text.title}</h2>
    <p className="profile-hint" id="automation-hint">{text.hint}</p>
    <ApiSwitch locale={locale} enabled={enabled} />
    <p className="profile-hint">{enabled ? api.activeTokens(activeTokens) : api.switchHint}</p>
    {enabled && <div className="profile-languages automation-links">
      <Link className="button" href={`/${locale}/profile/settings/api`}>{api.manage}</Link>
      <Link className="button button-quiet" href={`/${locale}/profile/settings/automation`}>{text.openGuide}</Link>
    </div>}
  </section>;
}
