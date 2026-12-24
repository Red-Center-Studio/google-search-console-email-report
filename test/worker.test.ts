import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/types";

// The whole Worker, with Google, D1 and the mail provider replaced.
const SECRET = "test-secret";
let privateKey: string;

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const der = new Uint8Array((await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer);
  privateKey = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der))}\n-----END PRIVATE KEY-----`;
});
afterEach(() => vi.unstubAllGlobals());

function setUp(vars: Partial<Env> = {}, siteEntry: object[] = []) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (address: string, init: RequestInit) => {
    asked.push(address);
    if (address.startsWith("https://oauth2.googleapis.com/")) return Response.json({ access_token: "token" });
    if (address.endsWith("/webmasters/v3/sites")) return Response.json({ siteEntry });
    if (address.endsWith("/sitemaps")) return Response.json({ sitemap: [] });
    if (address.includes("broken.com")) return Response.json({ error: { message: "no access" } }, { status: 403 });
    const { dimensions } = JSON.parse(String(init.body)) as { dimensions?: string[] };
    const keys = { page: "https://acme.com/a", query: "drill", date: "2026-12-20" }[dimensions?.[0] ?? ""];
    return Response.json({ rows: [{ ...(keys && { keys: [keys] }), clicks: 2, impressions: 50, ctr: 0.04, position: 12 }] });
  });
  const saved: unknown[][] = [];
  const bind = (...values: unknown[]) => ({ values, all: async () => ({ results: [] }) });
  const send = vi.fn().mockResolvedValue({ messageId: "id-1" });
  const env = {
    DB: {
      prepare: () => ({ bind }),
      batch: async (statements: { values: unknown[] }[]) => saved.push(...statements.map(({ values }) => values)),
    },
    EMAIL: { send },
    GSC_SERVICE_ACCOUNT_EMAIL: "bot@example.iam.gserviceaccount.com",
    GSC_PRIVATE_KEY: privateKey,
    DIGEST_FROM_EMAIL: "from@example.com",
    DIGEST_TO_EMAIL: "to@example.com",
    ADMIN_SECRET: SECRET,
    ...vars,
  } as unknown as Env;
  const run = async (query = "", secret = SECRET) => {
    const headers = { authorization: `Bearer ${secret}` };
    const response = await worker.fetch(new Request(`https://worker.dev/run${query}`, { method: "POST", headers }), env);
    return { status: response.status, body: (await response.json()) as Record<string, any> };
  };
  return { asked, saved, send, env, run };
}

describe("POST /run", () => {
  it("reports every property the service account can read, saves the numbers and sends one email", async () => {
    const { run, saved, send } = setUp({}, [
      { siteUrl: "sc-domain:zebra.com", permissionLevel: "siteRestrictedUser" },
      { siteUrl: "sc-domain:not-verified.com", permissionLevel: "siteUnverifiedUser" },
      { siteUrl: "https://www.acme.com/", permissionLevel: "siteOwner" },
    ]);
    const { status, body } = await run();
    expect(status).toBe(200);
    expect(body).toMatchObject({ dryRun: false, mail: "cloudflare", messageId: "id-1", notes: [], failed: [] });
    expect(saved.map((values) => values[1])).toEqual(["https://www.acme.com/", "sc-domain:zebra.com"]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0].text).toContain("www.acme.com: 2 clicks");
  });

  it("reads only the properties in SITES when it is set, and one failure does not stop the others", async () => {
    const { run, asked, saved } = setUp({ SITES: "acme.com, broken.com" });
    const { body } = await run();
    expect(asked.some((address) => address.endsWith("/webmasters/v3/sites"))).toBe(false);
    expect(saved.map((values) => values[1])).toEqual(["sc-domain:acme.com"]);
    expect(body.failed).toEqual([{ siteUrl: "sc-domain:broken.com", error: "Search Console API 403: no access" }]);
  });

  it("makes six requests to Google for each property, which sets the limit on the Workers Free plan", async () => {
    const { run, asked } = setUp({ SITES: "acme.com" });
    await run("?dryRun=true");
    expect(asked.filter((address) => address.includes("acme.com"))).toHaveLength(6);
  });

  it("saves and sends nothing in a dry run", async () => {
    const { run, saved, send } = setUp({ SITES: "acme.com" });
    const { body } = await run("?dryRun=true");
    expect(body.html).toContain("acme.com");
    expect(saved).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it("explains what to do when the service account has no property yet", async () => {
    const { run, send } = setUp();
    const { body } = await run();
    expect(body.notes).toEqual([expect.stringContaining("bot@example.iam.gserviceaccount.com cannot read any")]);
    expect(send.mock.calls[0]?.[0].html).toContain("under Settings, Users and permissions");
    expect(send.mock.calls[0]?.[0].html).not.toContain("<table");
  });

  it("refuses a wrong secret, and everything while no secret is set", async () => {
    expect((await setUp().run("", "wrong")).status).toBe(401);
    expect((await setUp({ ADMIN_SECRET: "" }).run("", "")).status).toBe(401);
  });
});
