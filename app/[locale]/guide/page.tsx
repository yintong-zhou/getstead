import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import { guideCopy } from "@/components/guide/copy";
import { GuideView } from "@/components/guide/guide-view";
import { landingCopy } from "@/components/landing/copy";
import { BudgetMock, InvestmentsMock, NetWorthMock, OverviewMock, PropertyMock } from "@/components/landing/mocks";
import { isLocale } from "@/server/locale";
import { landingAlternates } from "@/server/seo";
import "@/components/landing/landing.css";
import "@/components/guide/guide.css";

// Static like the home page: the same page for everyone, signed in or not.
type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const copy = guideCopy[locale];
  return { title: `${copy.metaTitle} | getstead`, description: copy.metaDescription, alternates: landingAlternates(locale, "/guide") };
}

export default async function Guide({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const landing = landingCopy[locale];
  const other = locale === "en" ? "it" : "en";
  const mocks = {
    overview: <OverviewMock locale={locale} />,
    budget: <BudgetMock locale={locale} />,
    netWorth: <NetWorthMock locale={locale} />,
    investments: <InvestmentsMock locale={locale} />,
    property: <PropertyMock locale={locale} />,
  };

  return (
    <div className="landing docs">
      <a className="skip-link" href="#main">{landing.skip}</a>
      <header className="landing-nav">
        <div className="landing-wrap landing-nav-row">
          <Link className="wordmark" href={`/${locale}`} aria-label={landing.nav.home}><BrandMark /><span>getstead</span></Link>
          <nav className="landing-nav-links" aria-label={landing.nav.label}>
            <Link className="landing-link" href={`/${other}/guide`} lang={other} hrefLang={other}>{landing.nav.language}</Link>
            {/* Signed-in users go straight in; everyone else lands on the sign-in page. */}
            <Link className="landing-link" href={`/${locale}/overview`}>{guideCopy[locale].openApp}</Link>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <GuideView locale={locale} mocks={mocks} />
      </main>
    </div>
  );
}
