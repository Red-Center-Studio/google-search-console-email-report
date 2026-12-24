import { describe, expect, it } from "vitest";
import { digestWindows, findPage2Opportunities, parseSitemaps, pickTopQueries, sumWeeks } from "../src/gsc";

const row = (key: string, position: number, impressions: number) => ({ key, position, impressions, clicks: 0, ctr: 0 });

describe("findPage2Opportunities", () => {
  it("keeps positions 10.5 to 20.5 inclusive", () => {
    const pages = [row("a", 10.49, 50), row("b", 10.5, 50), row("c", 20.5, 50), row("d", 20.51, 50)];
    expect(findPage2Opportunities(pages).map((page) => page.key)).toEqual(["b", "c"]);
  });

  it("needs at least 20 impressions", () => {
    expect(findPage2Opportunities([row("a", 12, 19), row("b", 12, 20)]).map((page) => page.key)).toEqual(["b"]);
  });

  it("sorts by impressions without changing its input", () => {
    const pages = [row("low", 11, 30), row("high", 19, 900), row("mid", 15, 200)];
    expect(findPage2Opportunities(pages).map((page) => page.key)).toEqual(["high", "mid", "low"]);
    expect(pages.map((page) => page.key)).toEqual(["low", "high", "mid"]);
  });
});

describe("pickTopQueries", () => {
  it("puts non-branded queries first, then tops up with branded ones", () => {
    const queries = [row("Acme Tools", 1, 900), row("acme-tools login", 1, 800), row("drill bit sizes", 9, 40), row("torque chart", 5, 70)];
    expect(pickTopQueries(queries, ["acmetools"]).map((query) => [query.key, query.branded])).toEqual([
      ["torque chart", false],
      ["drill bit sizes", false],
      ["Acme Tools", true],
      ["acme-tools login", true],
    ]);
  });
});

describe("digestWindows", () => {
  it("covers 28 days ending three days ago and the 28 days before, and the last 7 days and the 7 before", () => {
    expect(digestWindows(new Date("2026-12-27T21:30:00Z"))).toEqual({
      current: { startDate: "2026-11-27", endDate: "2026-12-24" },
      previous: { startDate: "2026-10-30", endDate: "2026-11-26" },
      last7: { startDate: "2026-12-18", endDate: "2026-12-24" },
      prior7: { startDate: "2026-12-11", endDate: "2026-12-17" },
    });
  });
});

describe("sumWeeks", () => {
  const windows = digestWindows(new Date("2026-12-27T21:30:00Z"));
  const day = (date: string, impressions: number) => ({ keys: [date], clicks: 1, impressions, ctr: 0, position: 5 });
  const days = [day("2026-12-10", 999), day("2026-12-11", 40), day("2026-12-17", 60), day("2026-12-18", 5), day("2026-12-24", 7), day("2026-12-25", 999)];

  it("splits the days between the two weeks, counts a missing day as zero and ignores days outside", () => {
    expect(sumWeeks(days, windows, undefined)).toEqual({
      last7: { clicks: 2, impressions: 12 },
      prior7: { clicks: 2, impressions: 100 },
    });
  });

  it("gives no answer while Google is still counting one of the days", () => {
    expect(sumWeeks(days, windows, "2026-12-24")).toBeNull();
    expect(sumWeeks(days, windows, "2026-12-25")).not.toBeNull();
  });
});

describe("parseSitemaps", () => {
  it("counts web URLs only and treats Google's deprecated zero as not reported", () => {
    const web = { type: "web", submitted: "114", indexed: "0" };
    expect(parseSitemaps([{ path: "/a.xml", contents: [web, { type: "image", submitted: "300" }] }])).toEqual([
      { path: "/a.xml", submitted: 114, indexed: null },
    ]);
    expect(parseSitemaps([{ path: "/b.xml", contents: [{ ...web, indexed: "90" }] }])[0]?.indexed).toBe(90);
  });
});
