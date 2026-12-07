import Link from "next/link";
import type { Locale } from "@/server/locale";
import { profileCopy } from "./copy";

/** The Shortcut guide, on its own page so it reads comfortably on a phone. */
export function AutomationGuide({ locale, accounts, origin }: { locale: Locale; accounts: Record<string, string>; origin: string }) {
  const text = profileCopy[locale].automation;
  return <div className="profile-grid automation-guide">
    <section className="card profile-card" aria-labelledby="guide-quick-title">
      <h2 id="guide-quick-title">{text.quickTitle}</h2>
      <p className="profile-hint">{text.needToken} <Link href={`/${locale}/profile/settings`}>{text.backToSettings}</Link></p>
      <ol>{text.quickSteps.map((step) => <li key={step}>{step}</li>)}</ol>
      <h3>{text.accountIds}</h3>
      {Object.keys(accounts).length === 0 ? <p className="profile-hint">{text.noAccounts}</p> : <ul>
        {Object.entries(accounts).map(([name, id]) => <li key={id}>{name}: <code>{id}</code></li>)}
      </ul>}
    </section>
    <section className="card profile-card" aria-labelledby="guide-full-title">
      <h2 id="guide-full-title">{text.fullTitle}</h2>
      <ol>{text.fullSteps.map((step) => <li key={step}>{step}</li>)}</ol>
    </section>
    <section className="card profile-card" aria-labelledby="guide-api-title">
      <h2 id="guide-api-title">{text.addresses}</h2>
      <p>{text.howTo}</p>
      <p>{text.catalog} <code>{origin}/api/automation/catalog</code></p>
      <p>{text.entry} <code>{origin}/api/automation/movements</code></p>
      <p>{text.limits}</p>
      <p>{text.duplicates}</p>
    </section>
  </div>;
}
