export interface Env {
  DB: D1Database;
  EMAIL: SendEmail;
  GSC_SERVICE_ACCOUNT_EMAIL: string;
  GSC_PRIVATE_KEY: string;
  /** Optional: without it the digest goes out through Cloudflare Email Sending. */
  BREVO_API_KEY?: string;
  DIGEST_FROM_EMAIL: string;
  DIGEST_TO_EMAIL: string;
  /** Optional: the name the email comes from. */
  DIGEST_FROM_NAME?: string;
  /** Optional: properties to report, separated by commas. Empty means every property the service account can read. */
  SITES?: string;
  /** Optional: extra brand names, separated by commas. */
  BRAND_TERMS?: string;
  ADMIN_SECRET: string;
}

export interface SiteConfig {
  siteUrl: string;
  /** A query that contains one counts as branded. Lower case, without spaces and hyphens. */
  brandTerms: readonly string[];
}

/** Inclusive YYYY-MM-DD dates. */
export interface DateRange {
  startDate: string;
  endDate: string;
}

export interface Windows {
  current: DateRange;
  previous: DateRange;
  /** The last 7 days of `current`. */
  last7: DateRange;
  /** The 7 days before `last7`. */
  prior7: DateRange;
}

export interface Counts {
  clicks: number;
  impressions: number;
}

export interface Totals {
  clicks: number;
  impressions: number;
  /** 0 to 1. */
  ctr: number;
  /** null when there were no impressions. */
  position: number | null;
}

/** One searchanalytics row grouped by a single dimension; key is the page URL or the query. */
export interface MetricRow {
  key: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface TopQuery extends MetricRow {
  branded: boolean;
}

export interface SitemapCoverage {
  path: string;
  submitted: number;
  /** null when Google does not report it. */
  indexed: number | null;
}

export interface SiteData {
  siteUrl: string;
  current: Totals;
  previous: Totals;
  /** The last 7 days and the 7 before, or null while Google's numbers for those days are not complete. */
  week: { last7: Counts; prior7: Counts } | null;
  /** Every page-2 opportunity, highest impressions first. The email shows the first ten. */
  page2: MetricRow[];
  topQueries: TopQuery[];
  /** null when the sitemaps call failed; the reason is in sitemapError. */
  sitemaps: SitemapCoverage[] | null;
  sitemapError: string | null;
  /** Distinct pages with at least one impression in the window: the fewest pages that must be indexed. */
  pagesSeen: number;
}

export type SiteResult = { ok: true; data: SiteData } | { ok: false; siteUrl: string; error: string };

export interface Snapshot {
  siteUrl: string;
  runDate: string;
  clicks: number;
  impressions: number;
}

export type MailProvider = "brevo" | "cloudflare";

export interface Digest {
  subject: string;
  html: string;
  /** A short plain-text version. Spam filters mark down an email that has only HTML. */
  text: string;
}
