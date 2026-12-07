import Link from "next/link";
import type { Locale } from "@/server/locale";
import { CopyValue } from "./copy-value";
import { profileCopy } from "./copy";

type Step = { text: string; copy?: readonly { label?: string; value: string }[]; fields?: boolean };

/** The Shortcut guide, on its own page so it reads comfortably on a phone. Every value to type has a Copy button. */
export function AutomationGuide({ locale, accounts, origin }: { locale: Locale; accounts: Record<string, string>; origin: string }) {
  const text = profileCopy[locale].automation;
  const urls = { "{movements}": `${origin}/api/automation/movements`, "{catalog}": `${origin}/api/automation/catalog` };
  const fill = (value: string) => urls[value as keyof typeof urls] ?? value;
  const labels = { copy: text.copy, copied: text.copiedShort, failed: text.copyFailed };

  const accountList = Object.keys(accounts).length === 0
    ? <p className="profile-hint">{text.noAccounts}</p>
    : <div className="guide-values">
      <h3>{text.accountIds}</h3>
      {Object.entries(accounts).map(([name, id]) => <CopyValue key={id} label={name} value={id} {...labels} />)}
    </div>;

  const steps = (list: readonly Step[]) => <ol className="guide-steps">
    {list.map((step) => <li key={step.text}>
      <p>{step.text}</p>
      {step.copy && <div className="guide-values">
        {step.copy.map((item) => <CopyValue key={item.value} label={item.label} value={fill(item.value)} {...labels} />)}
      </div>}
      {step.fields && <>
        <ul className="guide-fields">
          {text.fields.map((field) => <li key={field.key}>
            <CopyValue label={`${text.fieldsHead.type}: ${field.type}`} value={field.key} {...labels} />
            <p className="profile-hint">{text.fieldsHead.value}: {field.value}</p>
          </li>)}
        </ul>
        {accountList}
      </>}
    </li>)}
  </ol>;

  return <div className="profile-grid automation-guide">
    <p className="guide-callout">{text.needToken} <Link href={`/${locale}/profile/settings`}>{text.backToSettings}</Link></p>
    <section className="card profile-card" aria-labelledby="guide-quick-title">
      <h2 id="guide-quick-title">{text.quickTitle}</h2>
      <p className="profile-hint">{text.quickIntro}</p>
      {steps(text.quickSteps)}
    </section>
    <section className="card profile-card" aria-labelledby="guide-full-title">
      <h2 id="guide-full-title">{text.fullTitle}</h2>
      <p className="profile-hint">{text.fullIntro}</p>
      {steps(text.fullSteps)}
    </section>
    <section className="card profile-card" aria-labelledby="guide-api-title">
      <h2 id="guide-api-title">{text.referenceTitle}</h2>
      <div className="guide-values">
        <CopyValue label={text.movementsLabel} value={urls["{movements}"]} {...labels} />
        <CopyValue label={text.catalogLabel} value={urls["{catalog}"]} {...labels} />
        <CopyValue label={text.headerLabel} value="Authorization" {...labels} />
      </div>
      <p>{text.optional}</p>
      <p>{text.limits}</p>
      <p>{text.duplicates}</p>
    </section>
  </div>;
}
