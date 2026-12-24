import { describe, expect, it } from "vitest";
import { digestWindows, sumWeeks } from "../src/gsc";
import { buildDigest, describeDrop, sharpDrop } from "../src/report";
import type { SiteData } from "../src/types";

const windows = digestWindows(new Date("2026-12-27T21:30:00Z"));
const site = (name: string, now: number, before: number, extra: Partial<SiteData> = {}): SiteData => ({
  siteUrl: `sc-domain:${name}`,
  current: { clicks: 10, impressions: now, ctr: 0.01, position: 12 },
  previous: { clicks: 8, impressions: before, ctr: 0.01, position: 13 },
  week: { last7: { clicks: 2, impressions: 25 }, prior7: { clicks: 2, impressions: 25 } },
  page2: [],
  topQueries: [],
  sitemaps: [{ path: "/sitemap.xml", submitted: 50, indexed: null }],
  sitemapError: null,
  pagesSeen: 30,
  ...extra,
});

describe("describeDrop", () => {
  it("flags only drops of more than 20%", () => {
    expect(describeDrop(site("a.com", 80, 100), undefined)).toBeNull();
    expect(describeDrop(site("a.com", 79, 100), undefined)).toContain("down 21.0% on the previous 28 days");
    expect(describeDrop(site("a.com", 79, 0), undefined)).toBeNull();
  });

  it("also compares with last week's snapshot", () => {
    const lastWeek = { siteUrl: "sc-domain:a.com", runDate: "2026-12-20", clicks: 1, impressions: 200 };
    expect(describeDrop(site("a.com", 100, 100), lastWeek)).toContain("last week's digest (200 to 100)");
  });
});

const week = (before: number, now: number) => ({ last7: { clicks: 5, impressions: now }, prior7: { clicks: 20, impressions: before } });

describe("sharpDrop", () => {
  it("flags a fall of more than 40% from at least 100 impressions", () => {
    expect(sharpDrop(site("a.com", 1, 1, { week: week(100, 60) }))).toBeNull();
    expect(sharpDrop(site("a.com", 1, 1, { week: week(100, 59) }))).toBeCloseTo(0.41);
    expect(sharpDrop(site("a.com", 1, 1, { week: week(99, 0) }))).toBeNull();
    expect(sharpDrop(site("a.com", 1, 1, { week: week(100, 0) }))).toBe(1);
    expect(sharpDrop(site("a.com", 1, 1, { week: null }))).toBeNull();
  });
});

describe("buildDigest", () => {
  it("puts a sharp 7-day drop in the subject, above the table and in the plain text, even when the 28 days are up", () => {
    // Made-up numbers for 11 to 24 December 2026: 14 days, with a collapse on the eleventh.
    const impressions = [600, 580, 700, 900, 800, 720, 700, 650, 600, 500, 20, 10, 15, 5];
    const days = impressions.map((n, i) => ({ keys: [`2026-12-${11 + i}`], clicks: 1, impressions: n, ctr: 0, position: 9 }));
    const { subject, html, text } = buildDigest({
      results: [
        { ok: true, data: site("fell.com", 6000, 100, { week: sumWeeks(days, windows, undefined) }) },
        { ok: true, data: site("steady.com", 100, 100) },
      ],
      windows,
      lastWeek: new Map(),
      notes: [],
    });
    const warning = "Sharp drop: fell.com was shown 64.0% less in the last 7 days (5,000 to 1,800 impressions, 7 to 7 clicks).";
    expect(subject).toContain("24 Dec 2026: fell.com down 64% in 7 days, 20 clicks");
    expect(html.indexOf(warning)).toBeGreaterThan(0);
    expect(html.indexOf(warning)).toBeLessThan(html.indexOf("<table"));
    expect(text).toContain(warning);
    expect(html).toContain("No page-2 opportunities or notable drops: steady.com.");
  });

  it("counts the domains in the subject when more than two fell", () => {
    const results = ["a.com", "b.com", "c.com"].map((name) => ({ ok: true as const, data: site(name, 100, 100, { week: week(500, 50) }) }));
    const { subject } = buildDigest({ results, windows, lastWeek: new Map(), notes: [] });
    expect(subject).toContain(": 3 domains down sharply in 7 days, 30 clicks");
  });

  it("says so when Google has not finished counting, instead of warning or staying silent", () => {
    const { subject, html, text } = buildDigest({
      results: [{ ok: true, data: site("late.com", 100, 100, { week: null }) }],
      windows,
      lastWeek: new Map(),
      notes: [],
    });
    const said = "Google has not finished counting the last 7 days for late.com, so sharp drops were not checked there.";
    expect(subject).not.toContain("down");
    expect(html).toContain(said);
    expect(text).toContain(said);
  });

  it("reports a failed domain, breaks down only domains to act on, and escapes text from Google", () => {
    const page = { key: "https://b.com/?a=1&b=<x>", clicks: 1, impressions: 90, ctr: 0.01, position: 14.2 };
    const { subject, html, text } = buildDigest({
      results: [
        { ok: true, data: site("quiet.com", 100, 100) },
        { ok: true, data: site("b.com", 100, 100, { page2: [page] }) },
        { ok: false, siteUrl: "sc-domain:broken.com", error: "Search Console API 403: no access" },
      ],
      windows,
      lastWeek: new Map(),
      notes: [],
    });
    expect(subject).toContain("1 of 3 domains failed");
    expect(html).toContain("broken.com could not be read. Search Console API 403: no access");
    expect(html).toContain("No page-2 opportunities or notable drops: quiet.com.");
    expect(html).toContain(">b.com</h2>");
    expect(html).not.toContain(">quiet.com</h2>");
    expect(html).toContain("https://b.com/?a=1&amp;b=&lt;x&gt;");
    expect(html).toContain("30+ / 50");
    expect(text).toContain("b.com: 10 clicks (+25.0%), 100 impressions (0.0%), average position 12.0, page-2 opportunities: 1");
    expect(text).toContain("broken.com: could not be read. Search Console API 403: no access");
  });

  it("stays well under the size at which Gmail cuts off an email, with every section full", () => {
    const metrics = { clicks: 1234, impressions: 123456, ctr: 0.01, position: 14.2 };
    const results = Array.from({ length: 7 }, (_, n) => {
      const name = `a-fairly-long-domain-${n}.com.au`;
      const page2 = Array.from({ length: 30 }, (_, i) => ({ ...metrics, key: `https://www.${name}/${"x".repeat(90)}${i}` }));
      const topQueries = Array.from({ length: 5 }, (_, i) => ({ ...metrics, key: "q".repeat(200) + i, branded: false }));
      return { ok: true as const, data: site(name, 100, 1000, { page2, topQueries }) };
    });
    const { html } = buildDigest({ results, windows, lastWeek: new Map(), notes: [] });
    expect(new TextEncoder().encode(html).length).toBeLessThan(90_000);
  });

  it("shortens page addresses to the path, and keeps the host for a subdomain", () => {
    const metrics = { clicks: 0, impressions: 50, ctr: 0, position: 12 };
    const page2 = ["https://b.com/guides/one", "https://www.b.com/two"].map((key) => ({ ...metrics, key }));
    const { html } = buildDigest({
      results: [{ ok: true, data: site("b.com", 100, 100, { page2 }) }],
      windows,
      lastWeek: new Map(),
      notes: [],
    });
    expect(html).toContain('href="https://b.com/guides/one" style="color:#0b3d91">/guides/one</a>');
    expect(html).toContain(">www.b.com/two</a>");
  });
});
