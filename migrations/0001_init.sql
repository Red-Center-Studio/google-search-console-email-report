-- One row per property per run. clicks, impressions, ctr and avg_position cover the 28-day window
-- that ends three days before run_date (UTC).
CREATE TABLE weekly_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_date TEXT NOT NULL,
  site_url TEXT NOT NULL,
  clicks INTEGER NOT NULL,
  impressions INTEGER NOT NULL,
  ctr REAL NOT NULL,
  avg_position REAL,        -- NULL when the property had no impressions
  submitted_urls INTEGER,   -- NULL when the sitemaps call failed
  indexed_urls INTEGER,     -- NULL when Google does not report it (the API field is deprecated)
  page2_count INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Unique, so running twice on one day updates that day's row instead of adding a second one.
CREATE UNIQUE INDEX idx_weekly_snapshots_site_run ON weekly_snapshots (site_url, run_date);
