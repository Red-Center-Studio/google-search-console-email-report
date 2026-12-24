import type { Env, SiteConfig } from "./types";

/** A shorter name, such as "ab" from ab.com, would match far too many queries. */
const MIN_BRAND_LENGTH = 4;

/** SITES and BRAND_TERMS hold values separated by commas. */
export function splitList(list: string | undefined): string[] {
  return (list ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
}

/** "example.com" means its Domain property. "sc-domain:" and "https://" values are used as they are. */
export function toSiteUrl(entry: string): string {
  if (/^https?:\/\//.test(entry)) return entry.endsWith("/") ? entry : `${entry}/`;
  return entry.startsWith("sc-domain:") ? entry : `sc-domain:${entry}`;
}

/** Lower case, without spaces and hyphens, the way queries are compared with brand terms. */
export function compact(text: string): string {
  return text.toLowerCase().replace(/[\s-]+/g, "");
}

/** The main part of the domain name: "acmetools" for www.acme-tools.com.au. Null when it is too short to be useful. */
export function brandFromDomain(siteUrl: string): string | null {
  const host = siteUrl.replace(/^(sc-domain:|https?:\/\/)/, "").split("/")[0] ?? "";
  const labels = host.toLowerCase().split(".").filter((label) => label !== "www");
  const last = labels.at(-1) ?? "";
  const secondLast = labels.at(-2) ?? "";
  // Endings with two parts, such as .com.au and .co.uk.
  const ending = labels.length > 2 && last.length === 2 && secondLast.length <= 3 ? 2 : 1;
  const name = compact(labels.at(-1 - ending) ?? "");
  return name.length >= MIN_BRAND_LENGTH ? name : null;
}

/** Adds the brand terms to each property: the name in its domain, and everything in BRAND_TERMS. */
export function configureSites(siteUrls: readonly string[], env: Pick<Env, "BRAND_TERMS">): SiteConfig[] {
  const shared = splitList(env.BRAND_TERMS).map(compact).filter(Boolean);
  return siteUrls.map((siteUrl) => {
    const own = brandFromDomain(siteUrl);
    return { siteUrl, brandTerms: own ? [own, ...shared] : shared };
  });
}
