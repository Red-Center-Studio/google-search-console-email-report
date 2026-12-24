import { PAGE2_MAX_POSITION, PAGE2_MIN_IMPRESSIONS, PAGE2_MIN_POSITION } from "./gsc";
import { sumSitemaps } from "./snapshots";
import type { Digest, SiteData, SiteResult, Snapshot, Windows } from "./types";

const PAGE2_SHOWN = 10;
const DROP_THRESHOLD = -0.2;
/** Tested on three months of daily numbers from seven sites: it catches real collapses and skips normal ups and downs. */
const SHARP_DROP_THRESHOLD = -0.4;
/** Below this many impressions in the earlier 7 days, a big percentage means little. */
const SHARP_DROP_MIN_IMPRESSIONS = 100;
const SHARP_DROPS_NAMED = 2;
const QUERY_MAX_LENGTH = 90;

const SANS = "font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO = "font-family:Consolas,monospace";
// Gmail cuts off an email at about 102 KB, so text styles sit on the table and each cell carries only what differs.
const TABLE = `width="100%" cellpadding="8" cellspacing="0" style="border-collapse:collapse;margin:0 0 16px;${SANS};font-size:13px;line-height:1.45;color:#111"`;
const CELL = "border:1px solid #999";
const HEAD = `${CELL};background:#111;color:#fff;text-align:left`;
const NUMBER = `${CELL};${MONO};text-align:right`;
const NUMBER_AND_CHANGE = `${NUMBER};white-space:nowrap`;
const H2 = `${SANS};font-size:17px;line-height:1.3;margin:28px 0 8px;padding-top:12px;border-top:2px solid #111;color:#111`;
const NOTE = `${SANS};font-size:13px;line-height:1.5;margin:0 0 10px;color:#333`;
const UP = "#0a5c2b";
const DOWN = "#a30d1f";

export interface DigestInput {
  results: readonly SiteResult[];
  windows: Windows;
  lastWeek: ReadonlyMap<string, Snapshot>;
  /** Problems with the run itself, such as a database error. */
  notes: readonly string[];
}

/** Relative change as a fraction, or null when there is nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  return previous === 0 ? null : (current - previous) / previous;
}

/** Why a site's impressions count as a notable drop (more than 20%), or null when they do not. */
export function describeDrop(site: SiteData, lastWeek: Snapshot | undefined): string | null {
  const now = site.current.impressions;
  const reasons: string[] = [];
  const compare = (before: number, label: string) => {
    const change = percentChange(now, before);
    if (change !== null && change < DROP_THRESHOLD) {
      reasons.push(`down ${percent(-change)} on ${label} (${count(before)} to ${count(now)})`);
    }
  };
  compare(site.previous.impressions, "the previous 28 days");
  if (lastWeek) compare(lastWeek.impressions, "last week's digest");
  return reasons.length ? `Impressions ${reasons.join(", and ")}.` : null;
}

/** How far impressions fell in the last 7 days, as a fraction, when that is a sharp drop. Otherwise null. */
export function sharpDrop({ week }: SiteData): number | null {
  if (!week || week.prior7.impressions < SHARP_DROP_MIN_IMPRESSIONS) return null;
  const change = percentChange(week.last7.impressions, week.prior7.impressions);
  return change !== null && change < SHARP_DROP_THRESHOLD ? -change : null;
}

export function buildDigest({ results, windows, lastWeek, notes }: DigestInput): Digest {
  const sites = results.flatMap((result) => (result.ok ? [result.data] : []));
  const failures = results.flatMap((result) => (result.ok ? [] : [result]));
  const total = (pick: (site: SiteData) => number) => sites.reduce((sum, site) => sum + pick(site), 0);

  const headline = sites.length
    ? `${count(total((s) => s.current.clicks))} clicks (${signedPercent(
        percentChange(total((s) => s.current.clicks), total((s) => s.previous.clicks)),
      )}), ${count(total((s) => s.current.impressions))} impressions (${signedPercent(
        percentChange(total((s) => s.current.impressions), total((s) => s.previous.impressions)),
      )})`
    : "no data";
  const sharp = sites.flatMap((site) => {
    const fall = sharpDrop(site);
    return fall === null || !site.week ? [] : [{ name: domain(site.siteUrl), fall, ...site.week }];
  });
  const sharpWarnings = sharp.map(
    ({ name, fall, last7, prior7 }) =>
      `Sharp drop: ${name} was shown ${percent(fall)} less in the last 7 days (${count(prior7.impressions)} to ` +
      `${count(last7.impressions)} impressions, ${count(prior7.clicks)} to ${count(last7.clicks)} clicks).`,
  );
  const sharpSubject =
    sharp.length > SHARP_DROPS_NAMED
      ? `${sharp.length} domains down sharply in 7 days, `
      : sharp.map(({ name, fall }) => `${name} down ${Math.round(fall * 100)}% in 7 days, `).join("");
  const unchecked = sites.filter((site) => !site.week).map((site) => domain(site.siteUrl));
  const uncheckedNote = unchecked.length
    ? `Google has not finished counting the last 7 days for ${unchecked.join(", ")}, so sharp drops were not checked there.`
    : "";

  const failed = failures.length ? `, ${failures.length} of ${results.length} domains failed` : "";
  const subject = `Search Console digest to ${longDate(windows.current.endDate)}: ${sharpSubject}${headline}${failed}`;

  const sections: string[] = [];
  const quiet: string[] = [];
  for (const site of sites) {
    const drop = describeDrop(site, lastWeek.get(site.siteUrl));
    if (drop || sharpDrop(site) !== null || site.page2.length) sections.push(siteSection(site, drop));
    else quiet.push(domain(site.siteUrl));
  }

  const body = [
    `<h1 style="${SANS};font-size:21px;line-height:1.3;margin:0 0 4px;color:#111">Search Console digest</h1>`,
    note(
      `${longDate(windows.current.startDate)} to ${longDate(windows.current.endDate)}, compared with ` +
        `${longDate(windows.previous.startDate)} to ${longDate(windows.previous.endDate)}.`,
    ),
    ...sharpWarnings.map((text) => alert(text)),
    uncheckedNote ? note(uncheckedNote) : "",
    ...(results.length
      ? [
          summaryTable(results, lastWeek),
          note(
            `Changes are against the previous 28 days. ${
              lastWeek.size
                ? `"wk" is the change since last week's digest.`
                : `Week-on-week changes ("wk") appear once there is a digest from a week earlier.`
            }`,
          ),
        ]
      : []),
    sites.some((site) => sumSitemaps(site).indexed === null && site.sitemaps?.length)
      ? note(
          `Google's API no longer reports how many sitemap URLs are indexed. A number with "+" is the pages that ` +
            `appeared in search in these 28 days, so at least that many are indexed.`,
        )
      : "",
    ...notes.map((text) => alert(text)),
    ...failures.map((failure) => alert(`${domain(failure.siteUrl)} could not be read. ${failure.error}`)),
    ...sites.flatMap((site) =>
      site.sitemapError ? [alert(`${domain(site.siteUrl)}: sitemaps could not be read. ${site.sitemapError}`)] : [],
    ),
    ...sections,
    quiet.length
      ? `<h2 style="${H2}">Nothing to act on</h2>${note(
          `No page-2 opportunities or notable drops: ${quiet.join(", ")}.`,
        )}`
      : "",
  ].join("\n");

  return {
    subject,
    html: `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:20px 12px;background:#fff">
<div style="max-width:760px;margin:0 auto">
${body}
</div>
</body>
</html>`,
    text: plainText(results, windows, [...sharpWarnings, ...(uncheckedNote ? [uncheckedNote] : [])], notes),
  };
}

/** The summary table as text, one line for each domain. */
function plainText(
  results: readonly SiteResult[],
  windows: Windows,
  warnings: readonly string[],
  notes: readonly string[],
): string {
  const versus = (current: number, previous: number) =>
    previous === 0 ? (current === 0 ? "no change" : "new") : signedPercent(percentChange(current, previous));
  const lines = results.map((result) => {
    if (!result.ok) return `${domain(result.siteUrl)}: could not be read. ${result.error}`;
    const { siteUrl, current, previous, page2 } = result.data;
    return (
      `${domain(siteUrl)}: ${count(current.clicks)} clicks (${versus(current.clicks, previous.clicks)}), ` +
      `${count(current.impressions)} impressions (${versus(current.impressions, previous.impressions)}), ` +
      `average position ${position(current.position)}, page-2 opportunities: ${page2.length}`
    );
  });
  return [
    "Search Console digest",
    `${longDate(windows.current.startDate)} to ${longDate(windows.current.endDate)}, compared with the previous 28 days.`,
    "",
    ...(warnings.length ? [...warnings, ""] : []),
    ...lines,
    ...(notes.length ? ["", ...notes] : []),
    "",
    "The HTML version of this email has the page and query tables.",
  ].join("\n");
}

function summaryTable(results: readonly SiteResult[], lastWeek: ReadonlyMap<string, Snapshot>): string {
  const rows = results.map((result) => {
    if (!result.ok) {
      return `<tr>${nameCell(result.siteUrl)}<td colspan="4" style="${CELL};color:${DOWN}">Could not be read, see below</td></tr>`;
    }
    const { data } = result;
    const { current, previous } = data;
    const week = lastWeek.get(data.siteUrl);
    const was = previous.position === null ? "" : small(`was ${previous.position.toFixed(1)}`);
    return `<tr valign="top">${nameCell(data.siteUrl)}
<td style="${NUMBER_AND_CHANGE}">${count(current.clicks)}${change(current.clicks, previous.clicks)}${weekChange(current.clicks, week?.clicks)}</td>
<td style="${NUMBER_AND_CHANGE}">${count(current.impressions)}${change(current.impressions, previous.impressions)}${weekChange(current.impressions, week?.impressions)}</td>
<td style="${NUMBER_AND_CHANGE}">${position(current.position)}${was}</td>
<td style="${NUMBER_AND_CHANGE}">${coverage(data)}</td></tr>`;
  });
  return `<table ${TABLE}>
<tr>${headings(["Domain", "Clicks", "Impressions", "Avg position", "Indexed / submitted"])}</tr>
${rows.join("\n")}
</table>`;
}

function siteSection(site: SiteData, drop: string | null): string {
  const { current, previous, page2, topQueries, sitemaps } = site;
  const parts = [`<h2 style="${H2}">${escapeHtml(domain(site.siteUrl))}</h2>`];
  if (drop) parts.push(alert(drop));
  parts.push(note(`CTR ${percent(current.ctr)}${previous.impressions ? `, was ${percent(previous.ctr)}` : ""}.`));

  if (page2.length) {
    const shown = page2.slice(0, PAGE2_SHOWN);
    const more = page2.length > shown.length ? ` Top ${shown.length} of ${page2.length} by impressions.` : "";
    parts.push(
      note(
        `<strong>Point internal links at these pages.</strong> Average position ${PAGE2_MIN_POSITION} to ` +
          `${PAGE2_MAX_POSITION}, at least ${PAGE2_MIN_IMPRESSIONS} impressions.${more}`,
        true,
      ),
      metricTable(
        "Page",
        shown.map((page) => ({
          ...page,
          label: `<a href="${escapeHtml(page.key)}" style="color:#0b3d91">${escapeHtml(pageLabel(page.key, site.siteUrl))}</a>`,
        })),
      ),
    );
  }
  if (topQueries.length) {
    parts.push(
      note("<strong>Top queries</strong>", true),
      metricTable(
        "Query",
        topQueries.map((query) => ({ ...query, label: escapeHtml(queryLabel(query.key)) + (query.branded ? " (brand)" : "") })),
      ),
    );
  }
  if (sitemaps && sitemaps.length > 1) {
    parts.push(
      note(
        `Sitemaps: ${sitemaps
          .map(({ path, submitted, indexed }) => `${path} (${indexed ?? "not reported"} / ${count(submitted)})`)
          .join(", ")}`,
      ),
    );
  }
  return parts.join("\n");
}

function metricTable(
  label: string,
  rows: { label: string; clicks: number; impressions: number; position: number }[],
): string {
  return `<table ${TABLE}>
<tr>${headings([label, "Impressions", "Clicks", "Position"])}</tr>
${rows
  .map(
    (row) => `<tr valign="top"><td style="${CELL};word-break:break-word">${row.label}</td>
<td style="${NUMBER}">${count(row.impressions)}</td><td style="${NUMBER}">${count(row.clicks)}</td><td style="${NUMBER}">${row.position.toFixed(1)}</td></tr>`,
  )
  .join("\n")}
</table>`;
}

/** "41 / 114" when Google reports indexed URLs, "41+ / 114" when it is only known from search appearances. */
function coverage(site: SiteData): string {
  const { submitted, indexed } = sumSitemaps(site);
  if (submitted === null) return "n/a";
  if (!site.sitemaps?.length) return `${count(site.pagesSeen)}+ / 0${small("no sitemap")}`;
  return `${indexed === null ? `${count(site.pagesSeen)}+` : count(indexed)} / ${count(submitted)}`;
}

function change(current: number, previous: number): string {
  const difference = current - previous;
  if (difference === 0) return small("no change");
  const relative = percentChange(current, previous);
  const sign = difference > 0 ? "+" : "-";
  return small(
    `${sign}${count(Math.abs(difference))} (${relative === null ? "new" : signedPercent(relative)})`,
    difference > 0 ? UP : DOWN,
  );
}

function weekChange(current: number, lastWeek: number | undefined): string {
  if (lastWeek === undefined) return "";
  return small(`wk ${signedPercent(percentChange(current, lastWeek))}`);
}

function headings(labels: string[]): string {
  return labels.map((label, i) => `<th style="${HEAD}${i ? ";text-align:right" : ""}">${label}</th>`).join("");
}

function nameCell(siteUrl: string): string {
  return `<td style="${CELL};font-weight:600">${escapeHtml(domain(siteUrl))}</td>`;
}

function small(text: string, color = "#333"): string {
  return `<br><span style="font-size:11px;color:${color}">${text}</span>`;
}

/** Text is escaped unless `html` is set. */
function note(text: string, html = false): string {
  return `<p style="${NOTE}">${html ? text : escapeHtml(text)}</p>`;
}

function alert(text: string): string {
  return `<p style="${NOTE};color:${DOWN};border:1px solid ${DOWN};padding:8px">${escapeHtml(text)}</p>`;
}

/** The path alone on the domain itself, and the host too on a subdomain such as www. */
function pageLabel(url: string, siteUrl: string): string {
  const label = url.replace(/^https?:\/\//, "");
  const home = `${domain(siteUrl)}/`;
  return label.startsWith(home) ? label.slice(home.length - 1) : label;
}

/** Some queries are hundreds of characters of search operators. */
function queryLabel(query: string): string {
  return query.length > QUERY_MAX_LENGTH ? `${query.slice(0, QUERY_MAX_LENGTH).trimEnd()}...` : query;
}

function domain(siteUrl: string): string {
  return siteUrl.replace(/^(sc-domain:|https?:\/\/)/, "").replace(/\/$/, "");
}

function count(value: number): string {
  return value.toLocaleString("en-AU");
}

function position(value: number | null): string {
  return value === null ? "n/a" : value.toFixed(1);
}

function percent(fraction: number): string {
  return `${(fraction * 100).toFixed(1)}%`;
}

function signedPercent(fraction: number | null): string {
  if (fraction === null) return "n/a";
  return `${fraction > 0 ? "+" : ""}${percent(fraction)}`;
}

function longDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
