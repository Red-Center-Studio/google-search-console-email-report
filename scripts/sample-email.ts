// Writes sample-email.html, so you can see the email without a Google account. All sites and numbers are made up.
import { writeFileSync } from "node:fs";
import { digestWindows } from "../src/gsc";
import { buildDigest } from "../src/report";
import type { MetricRow, SiteData, Snapshot, TopQuery } from "../src/types";

const row = (key: string, impressions: number, clicks: number, position: number): MetricRow => ({
  key,
  impressions,
  clicks,
  position,
  ctr: clicks / impressions,
});
const query = (key: string, impressions: number, clicks: number, position: number, branded = false): TopQuery => ({
  ...row(key, impressions, clicks, position),
  branded,
});

const bakery: SiteData = {
  siteUrl: "sc-domain:northside-bakery.example",
  current: { clicks: 412, impressions: 18_240, ctr: 412 / 18_240, position: 11.8 },
  previous: { clicks: 355, impressions: 15_910, ctr: 355 / 15_910, position: 13.1 },
  week: { last7: { clicks: 108, impressions: 4710 }, prior7: { clicks: 101, impressions: 4580 } },
  page2: [
    row("https://northside-bakery.example/guides/sourdough-starter", 2140, 19, 12.4),
    row("https://northside-bakery.example/birthday-cakes", 1315, 11, 11.2),
    row("https://northside-bakery.example/gluten-free-bread", 640, 4, 16.9),
  ],
  topQueries: [
    query("sourdough starter too runny", 1480, 22, 8.7),
    query("birthday cake order near me", 1105, 31, 9.4),
    query("how long does rye bread keep", 870, 12, 10.1),
    query("gluten free bakery", 655, 6, 15.3),
    query("bread delivery saturday", 402, 9, 7.8),
  ],
  sitemaps: [{ path: "https://northside-bakery.example/sitemap.xml", submitted: 114, indexed: null }],
  sitemapError: null,
  pagesSeen: 97,
};
const cycles: SiteData = {
  siteUrl: "sc-domain:harbour-cycles.example",
  current: { clicks: 96, impressions: 7350, ctr: 96 / 7350, position: 18.6 },
  previous: { clicks: 131, impressions: 9480, ctr: 131 / 9480, position: 16.2 },
  week: { last7: { clicks: 8, impressions: 690 }, prior7: { clicks: 33, impressions: 2410 } },
  page2: [row("https://harbour-cycles.example/service/wheel-truing", 480, 3, 13.7)],
  topQueries: [
    query("wheel truing cost", 520, 5, 12.9),
    query("bike service price list", 455, 7, 11.6),
    query("harbour cycles", 210, 38, 1.2, true),
  ],
  sitemaps: [{ path: "https://harbour-cycles.example/sitemap.xml", submitted: 62, indexed: null }],
  sitemapError: null,
  pagesSeen: 41,
};
const notary: SiteData = {
  siteUrl: "sc-domain:quiet-notary.example",
  current: { clicks: 21, impressions: 890, ctr: 21 / 890, position: 7.4 },
  previous: { clicks: 20, impressions: 860, ctr: 20 / 860, position: 7.6 },
  week: { last7: { clicks: 5, impressions: 226 }, prior7: { clicks: 6, impressions: 219 } },
  page2: [],
  topQueries: [query("notary open saturday", 240, 9, 4.8)],
  sitemaps: [{ path: "https://quiet-notary.example/sitemap.xml", submitted: 12, indexed: null }],
  sitemapError: null,
  pagesSeen: 11,
};

const lastWeek = new Map<string, Snapshot>(
  [
    { siteUrl: bakery.siteUrl, clicks: 398, impressions: 17_860 },
    { siteUrl: cycles.siteUrl, clicks: 121, impressions: 9070 },
    { siteUrl: notary.siteUrl, clicks: 22, impressions: 883 },
  ].map((snapshot) => [snapshot.siteUrl, { ...snapshot, runDate: "2026-12-21" }]),
);

const { subject, html } = buildDigest({
  results: [bakery, cycles, notary].map((data) => ({ ok: true, data })),
  windows: digestWindows(new Date("2026-12-28T07:17:00Z")),
  lastWeek,
  notes: [],
});
writeFileSync("sample-email.html", html);
console.log(`Subject: ${subject}\nWrote sample-email.html`);
