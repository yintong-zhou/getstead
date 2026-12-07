import Link from "next/link";
import type { RequestDto, RequestStats } from "@/server/automation/requests";
import type { TokenDto } from "@/server/automation/tokens";
import type { Locale } from "@/server/locale";
import { apiCopy } from "./api-copy";
import { ApiOutcomes, ApiOverview } from "./api-overview";
import { ApiRecent } from "./api-requests";
import { ApiSwitch } from "./api-switch";
import { ApiTokens } from "./api-tokens";
import { CopyValue } from "./copy-value";
import { profileCopy } from "./copy";
import "./profile.css";
import "./api.css";

type Props = { locale: Locale; origin: string; tokens: TokenDto[]; stats: RequestStats; recent: RequestDto[] };

/** The API page (profile/settings/api): overview, tokens, outcomes and connection, and the latest requests. The full log is its own page. */
export function ApiDashboard({ locale, origin, tokens, stats, recent }: Props) {
  const text = apiCopy[locale];
  const guide = profileCopy[locale].automation;
  const labels = { copy: guide.copy, copied: guide.copiedShort, failed: guide.copyFailed };
  return <div className="api-page">
    <ApiOverview locale={locale} stats={stats} />
    <div className="api-columns">
      <div className="api-main">
        <ApiTokens locale={locale} tokens={tokens} requests={stats.byToken} />
        <ApiRecent locale={locale} requests={recent} total={stats.totals.total} />
      </div>
      <div className="api-side">
        <ApiOutcomes locale={locale} stats={stats} />
        <section className="card api-connection" aria-labelledby="api-connection-title">
          <h2 id="api-connection-title">{text.connectionTitle}</h2>
          <div className="guide-values">
            <CopyValue label={text.baseUrl} value={`${origin}/api/automation/movements`} {...labels} />
            <CopyValue label={text.catalogUrl} value={`${origin}/api/automation/catalog`} {...labels} />
          </div>
          <Link className="text-link api-guide-link" href={`/${locale}/profile/settings/automation`}>{text.guide}</Link>
          <ApiSwitch locale={locale} enabled />
          <p className="profile-hint">{text.switchHint}</p>
        </section>
      </div>
    </div>
  </div>;
}
