import { errorMessage, fetchWithRetry } from "./http";
import { compact } from "./sites";
import type {
  Counts,
  DateRange,
  MetricRow,
  SiteConfig,
  SiteData,
  SitemapCoverage,
  TopQuery,
  Totals,
  Windows,
} from "./types";

const API = "https://www.googleapis.com/webmasters/v3/sites";
const ROW_LIMIT = 25_000; // the API's maximum per request
const MAX_ROWS = 100_000;
const DAY_MS = 86_400_000;

const WINDOW_DAYS = 28;
const WEEK_DAYS = 7;
const DATA_LAG_DAYS = 3;
export const PAGE2_MIN_POSITION = 10.5;
export const PAGE2_MAX_POSITION = 20.5;
export const PAGE2_MIN_IMPRESSIONS = 20;
const TOP_QUERIES = 5;

interface ApiRow {
  keys?: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

interface ApiSitemap {
  path: string;
  contents?: { type: string; submitted?: string | number; indexed?: string | number }[];
}

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The 28 days ending three days before `now` (UTC) and the 28 days before those, and the same for 7 days. */
export function digestWindows(now: Date): Windows {
  const daysAgo = (days: number) => isoDate(new Date(now.getTime() - days * DAY_MS));
  const range = (endDaysAgo: number, days: number): DateRange => ({
    startDate: daysAgo(endDaysAgo + days - 1),
    endDate: daysAgo(endDaysAgo),
  });
  return {
    current: range(DATA_LAG_DAYS, WINDOW_DAYS),
    previous: range(DATA_LAG_DAYS + WINDOW_DAYS, WINDOW_DAYS),
    last7: range(DATA_LAG_DAYS, WEEK_DAYS),
    prior7: range(DATA_LAG_DAYS + WEEK_DAYS, WEEK_DAYS),
  };
}

/**
 * Adds up daily rows into the last 7 days and the 7 before. A day without a row had no impressions, unless Google
 * is still counting it: then the week would look like a drop that did not happen, so the answer is null.
 */
export function sumWeeks(
  days: readonly ApiRow[],
  { last7, prior7 }: Windows,
  firstIncompleteDate: string | undefined,
): SiteData["week"] {
  if (firstIncompleteDate && firstIncompleteDate <= last7.endDate) return null;
  const sum = ({ startDate, endDate }: DateRange): Counts =>
    days
      .filter(({ keys }) => keys?.[0] !== undefined && keys[0] >= startDate && keys[0] <= endDate)
      .reduce((all, day) => ({ clicks: all.clicks + day.clicks, impressions: all.impressions + day.impressions }), {
        clicks: 0,
        impressions: 0,
      });
  return { last7: sum(last7), prior7: sum(prior7) };
}

/** Pages ranking just off page one, highest impressions first: the best targets for internal links. */
export function findPage2Opportunities(pages: readonly MetricRow[]): MetricRow[] {
  return pages
    .filter(
      (page) =>
        page.position >= PAGE2_MIN_POSITION &&
        page.position <= PAGE2_MAX_POSITION &&
        page.impressions >= PAGE2_MIN_IMPRESSIONS,
    )
    .sort((a, b) => b.impressions - a.impressions);
}

/** Non-branded queries by impressions, topped up with branded ones when there are fewer than five. */
export function pickTopQueries(queries: readonly MetricRow[], brandTerms: readonly string[]): TopQuery[] {
  return queries
    .map((query) => {
      const text = compact(query.key);
      return { ...query, branded: brandTerms.some((term) => text.includes(term)) };
    })
    .sort((a, b) => Number(a.branded) - Number(b.branded) || b.impressions - a.impressions)
    .slice(0, TOP_QUERIES);
}

/**
 * Submitted and indexed web URLs per sitemap. Google has deprecated `indexed` and leaves it at zero,
 * so a zero next to submitted URLs means "not reported", not "nothing is indexed".
 */
export function parseSitemaps(sitemaps: readonly ApiSitemap[]): SitemapCoverage[] {
  return sitemaps.map(({ path, contents = [] }) => {
    const web = contents.filter((content) => content.type === "web");
    const submitted = web.reduce((sum, content) => sum + Number(content.submitted ?? 0), 0);
    const indexed = web.reduce((sum, content) => sum + Number(content.indexed ?? 0), 0);
    return { path, submitted, indexed: indexed === 0 && submitted > 0 ? null : indexed };
  });
}

/** Without a site, the address is the list of all properties. */
async function callApi<T>(token: string, siteUrl: string | null, path: string, body?: object): Promise<T> {
  const address = siteUrl === null ? API : `${API}/${encodeURIComponent(siteUrl)}/${path}`;
  const response = await fetchWithRetry(address, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    ...(body && { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  if (!response.ok) {
    let detail = text.slice(0, 300);
    try {
      detail = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? detail;
    } catch {
      // Not JSON: keep the raw text.
    }
    throw new Error(`Search Console API ${response.status}: ${detail}`);
  }
  return JSON.parse(text) as T;
}

/** Every property the service account can read, in alphabetical order. */
export async function listSites(token: string): Promise<string[]> {
  const { siteEntry = [] } = await callApi<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>(token, null, "");
  return siteEntry
    .filter((site) => site.permissionLevel !== "siteUnverifiedUser")
    .map((site) => site.siteUrl)
    .sort();
}

async function fetchTotals(token: string, siteUrl: string, range: DateRange): Promise<Totals> {
  const { rows } = await callApi<{ rows?: ApiRow[] }>(token, siteUrl, "searchAnalytics/query", {
    ...range,
    type: "web",
  });
  const row = rows?.[0];
  if (!row || row.impressions === 0) return { clicks: 0, impressions: 0, ctr: 0, position: null };
  return { clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, position: row.position };
}

/** Google names the first day it is still counting only when asked for unfinished data too, by date. */
async function fetchWeek(token: string, siteUrl: string, windows: Windows): Promise<SiteData["week"]> {
  const { rows = [], metadata } = await callApi<{ rows?: ApiRow[]; metadata?: { firstIncompleteDate?: string } }>(
    token,
    siteUrl,
    "searchAnalytics/query",
    {
      startDate: windows.prior7.startDate,
      endDate: windows.last7.endDate,
      type: "web",
      dimensions: ["date"],
      dataState: "all",
    },
  );
  return sumWeeks(rows, windows, metadata?.firstIncompleteDate);
}

/** All rows for one dimension. The API sorts by clicks, so sorting by impressions needs the full set. */
async function fetchRows(
  token: string,
  siteUrl: string,
  range: DateRange,
  dimension: "page" | "query",
): Promise<MetricRow[]> {
  const all: MetricRow[] = [];
  while (all.length < MAX_ROWS) {
    const { rows = [] } = await callApi<{ rows?: ApiRow[] }>(token, siteUrl, "searchAnalytics/query", {
      ...range,
      type: "web",
      dimensions: [dimension],
      rowLimit: ROW_LIMIT,
      startRow: all.length,
    });
    for (const { keys, clicks, impressions, ctr, position } of rows) {
      all.push({ key: keys?.[0] ?? "", clicks, impressions, ctr, position });
    }
    if (rows.length < ROW_LIMIT) break;
  }
  return all;
}

export async function fetchSiteData(token: string, site: SiteConfig, windows: Windows): Promise<SiteData> {
  const { siteUrl } = site;
  const current = await fetchTotals(token, siteUrl, windows.current);
  const previous = await fetchTotals(token, siteUrl, windows.previous);
  const week = await fetchWeek(token, siteUrl, windows);
  const pages = await fetchRows(token, siteUrl, windows.current, "page");
  const queries = await fetchRows(token, siteUrl, windows.current, "query");

  // Coverage is secondary: if it fails, keep the performance data and report the reason.
  let sitemaps: SitemapCoverage[] | null = null;
  let sitemapError: string | null = null;
  try {
    const { sitemap = [] } = await callApi<{ sitemap?: ApiSitemap[] }>(token, siteUrl, "sitemaps");
    sitemaps = parseSitemaps(sitemap);
  } catch (error) {
    sitemapError = errorMessage(error);
  }

  return {
    siteUrl,
    current,
    previous,
    week,
    page2: findPage2Opportunities(pages),
    topQueries: pickTopQueries(queries, site.brandTerms),
    sitemaps,
    sitemapError,
    pagesSeen: new Set(pages.map((page) => page.key.split("#")[0])).size,
  };
}
