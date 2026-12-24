import { describe, expect, it } from "vitest";
import { brandFromDomain, configureSites, splitList, toSiteUrl } from "../src/sites";

describe("splitList", () => {
  it("reads one value or several, and ignores spaces and stray commas", () => {
    expect(splitList(" a@example.com\n")).toEqual(["a@example.com"]);
    expect(splitList("a.com, b.com,,")).toEqual(["a.com", "b.com"]);
    expect(splitList(undefined)).toEqual([]);
  });
});

describe("toSiteUrl", () => {
  it("turns a bare domain into its Domain property and keeps the other forms", () => {
    expect(toSiteUrl("example.com")).toBe("sc-domain:example.com");
    expect(toSiteUrl("sc-domain:example.com")).toBe("sc-domain:example.com");
    expect(toSiteUrl("https://www.example.com")).toBe("https://www.example.com/");
    expect(toSiteUrl("https://example.com/blog/")).toBe("https://example.com/blog/");
  });
});

describe("brandFromDomain", () => {
  it.each([
    ["sc-domain:acme-tools.com", "acmetools"],
    ["sc-domain:acmetools.com.au", "acmetools"],
    ["https://www.acmetools.co.uk/shop/", "acmetools"],
    ["sc-domain:blog.acmetools.io", "acmetools"],
    ["sc-domain:ab.com", null],
    ["https://www.bbc.co/", null],
  ])("finds the name in %s", (siteUrl, name) => {
    expect(brandFromDomain(siteUrl)).toBe(name);
  });
});

describe("configureSites", () => {
  it("adds the shared brand terms to every property", () => {
    expect(configureSites(["sc-domain:acmetools.com", "sc-domain:ab.com"], { BRAND_TERMS: "Acme Pro, A-B" })).toEqual([
      { siteUrl: "sc-domain:acmetools.com", brandTerms: ["acmetools", "acmepro", "ab"] },
      { siteUrl: "sc-domain:ab.com", brandTerms: ["acmepro", "ab"] },
    ]);
  });
});
