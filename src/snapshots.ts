import type { SiteData, Snapshot } from "./types";

export function sumSitemaps(data: SiteData): { submitted: number | null; indexed: number | null } {
  if (!data.sitemaps) return { submitted: null, indexed: null };
  const reported = data.sitemaps.filter((sitemap) => sitemap.indexed !== null);
  return {
    submitted: data.sitemaps.reduce((sum, sitemap) => sum + sitemap.submitted, 0),
    indexed: reported.length ? reported.reduce((sum, sitemap) => sum + (sitemap.indexed ?? 0), 0) : null,
  };
}

/** Last week's snapshot per site: the newest one that is 6 to 13 days old, so extra manual runs do not skew it. */
export async function loadLastWeek(db: D1Database, runDate: string): Promise<Map<string, Snapshot>> {
  const { results } = await db
    .prepare(
      `SELECT site_url AS siteUrl, run_date AS runDate, clicks, impressions
       FROM weekly_snapshots
       WHERE run_date BETWEEN date(?1, '-13 days') AND date(?1, '-6 days')
       ORDER BY run_date`,
    )
    .bind(runDate)
    .all<Snapshot>();
  return new Map(results.map((snapshot) => [snapshot.siteUrl, snapshot]));
}

export async function saveSnapshots(db: D1Database, runDate: string, sites: readonly SiteData[]): Promise<void> {
  if (sites.length === 0) return;
  const insert = db.prepare(
    `INSERT INTO weekly_snapshots
       (run_date, site_url, clicks, impressions, ctr, avg_position, submitted_urls, indexed_urls, page2_count)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (site_url, run_date) DO UPDATE SET
       clicks = excluded.clicks,
       impressions = excluded.impressions,
       ctr = excluded.ctr,
       avg_position = excluded.avg_position,
       submitted_urls = excluded.submitted_urls,
       indexed_urls = excluded.indexed_urls,
       page2_count = excluded.page2_count,
       created_at = excluded.created_at`,
  );
  await db.batch(
    sites.map((site) => {
      const { submitted, indexed } = sumSitemaps(site);
      const { clicks, impressions, ctr, position } = site.current;
      return insert.bind(
        runDate, site.siteUrl, clicks, impressions, ctr, position, submitted, indexed, site.page2.length,
      );
    }),
  );
}
