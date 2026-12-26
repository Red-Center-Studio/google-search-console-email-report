import { mailProvider, sendDigest } from "./email";
import { getAccessToken } from "./google-auth";
import { digestWindows, fetchSiteData, isoDate, listSites } from "./gsc";
import { errorMessage } from "./http";
import { buildDigest } from "./report";
import { configureSites, splitList, toSiteUrl } from "./sites";
import { loadLastWeek, saveSnapshots } from "./snapshots";
import type { Digest, Env, SiteConfig, SiteResult, Snapshot, Windows } from "./types";

const CONCURRENT_SITES = 3;
const REQUIRED = [
  "GSC_SERVICE_ACCOUNT_EMAIL",
  "GSC_PRIVATE_KEY",
  "DIGEST_FROM_EMAIL",
  "DIGEST_TO_EMAIL",
] as const;

interface RunResult extends Digest {
  runDate: string;
  messageId: string | null;
  notes: string[];
  results: SiteResult[];
}

export default {
  async scheduled(controller, env) {
    const run = await runDigest(env, new Date(controller.scheduledTime), false);
    console.log(JSON.stringify(summarise(run)));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/run") return Response.json({ error: "Not found" }, { status: 404 });
    if (request.method !== "POST") {
      return Response.json({ error: "Use POST" }, { status: 405, headers: { allow: "POST" } });
    }
    if (!(await isAuthorized(request, env.ADMIN_SECRET))) {
      return Response.json({ error: "Unauthorized" }, { status: 401, headers: { "www-authenticate": "Bearer" } });
    }
    // When dryRun is given, anything other than an explicit "false" is a dry run, so a typo never sends an email.
    const flag = url.searchParams.get("dryRun");
    const dryRun = flag !== null && flag !== "false";
    try {
      const run = await runDigest(env, new Date(), dryRun);
      return Response.json({ dryRun, mail: mailProvider(env), ...summarise(run), ...(dryRun && { results: run.results, html: run.html }) });
    } catch (error) {
      console.error(error);
      return Response.json({ error: errorMessage(error) }, { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;

/** Pulls every site, saves this week's snapshots and sends the email. A dry run does neither of the last two. */
async function runDigest(env: Env, now: Date, dryRun: boolean): Promise<RunResult> {
  const missing = REQUIRED.filter((name) => !env[name]?.trim());
  if (missing.length) throw new Error(`Missing secrets: ${missing.join(", ")}`);

  const runDate = isoDate(now);
  const windows = digestWindows(now);
  const notes: string[] = [];

  const results = await fetchAllSites(env, windows, notes);

  let lastWeek = new Map<string, Snapshot>();
  try {
    lastWeek = await loadLastWeek(env.DB, runDate);
  } catch (error) {
    notes.push(`Last week's numbers could not be loaded. ${errorMessage(error)}`);
  }
  if (!dryRun) {
    try {
      await saveSnapshots(env.DB, runDate, results.flatMap((result) => (result.ok ? [result.data] : [])));
    } catch (error) {
      notes.push(`This week's numbers could not be saved, so next week has nothing to compare. ${errorMessage(error)}`);
    }
  }

  const digest = buildDigest({ results, windows, lastWeek, notes });
  const messageId = dryRun ? null : await sendDigest(env, digest);
  return { ...digest, runDate, messageId, notes, results };
}

/** A failure stays with its own site. If Google sign-in fails, every site reports that and the email still goes out. */
async function fetchAllSites(env: Env, windows: Windows, notes: string[]): Promise<SiteResult[]> {
  const token = getAccessToken(env.GSC_SERVICE_ACCOUNT_EMAIL, env.GSC_PRIVATE_KEY);
  const sites = await findSites(env, token, notes);
  const results = new Array<SiteResult>(sites.length);
  const queue = [...sites.entries()];

  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [index, site] = next;
      try {
        results[index] = { ok: true, data: await fetchSiteData(await token, site, windows) };
      } catch (error) {
        console.error(`${site.siteUrl}: ${errorMessage(error)}`);
        results[index] = { ok: false, siteUrl: site.siteUrl, error: errorMessage(error) };
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENT_SITES }, worker));
  return results;
}

/** The properties in SITES, or every property the service account can read. Problems go into the email as notes. */
async function findSites(env: Env, token: Promise<string>, notes: string[]): Promise<SiteConfig[]> {
  const chosen = splitList(env.SITES).map(toSiteUrl);
  if (chosen.length) return configureSites(chosen, env);
  try {
    const found = await listSites(await token);
    if (!found.length) {
      notes.push(
        `${env.GSC_SERVICE_ACCOUNT_EMAIL.trim()} cannot read any Search Console property yet. Add it to each property ` +
          `under Settings, Users and permissions.`,
      );
    }
    return configureSites(found, env);
  } catch (error) {
    notes.push(`Your Search Console properties could not be listed. ${errorMessage(error)}`);
    return [];
  }
}

function summarise({ runDate, subject, messageId, notes, results }: RunResult) {
  return {
    runDate,
    subject,
    messageId,
    notes,
    failed: results.flatMap((result) => (result.ok ? [] : [{ siteUrl: result.siteUrl, error: result.error }])),
  };
}

/** Compares hashes byte by byte, so timing reveals nothing. Refuses everything while ADMIN_SECRET is unset. */
async function isAuthorized(request: Request, secret: string | undefined): Promise<boolean> {
  if (!secret) return false;
  const sha256 = async (text: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const given = await sha256(request.headers.get("authorization") ?? "");
  const expected = await sha256(`Bearer ${secret}`);
  return expected.reduce((difference, byte, i) => difference | (byte ^ (given[i] ?? 0)), 0) === 0;
}
