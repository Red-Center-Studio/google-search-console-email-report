import { sendWithBrevo } from "./brevo";
import { splitList } from "./sites";
import type { Digest, Env, MailProvider } from "./types";

/** Not "Search Console": a Google product name from another domain can look like phishing. */
const DEFAULT_SENDER_NAME = "Weekly search report";

/** Brevo when its key is set, otherwise Cloudflare Email Sending, which needs no key. */
export function mailProvider(env: Env): MailProvider {
  return env.BREVO_API_KEY?.trim() ? "brevo" : "cloudflare";
}

/** Sends the digest and returns the provider's message id. */
export async function sendDigest(env: Env, digest: Digest): Promise<string> {
  const to = splitList(env.DIGEST_TO_EMAIL);
  const senderName = env.DIGEST_FROM_NAME?.trim() || DEFAULT_SENDER_NAME;
  if (!to.length) throw new Error("DIGEST_TO_EMAIL has no address in it");
  if (mailProvider(env) === "brevo") return sendWithBrevo(env, digest, senderName, to);
  const { messageId } = await env.EMAIL.send({
    from: { name: senderName, email: env.DIGEST_FROM_EMAIL.trim() },
    to,
    subject: digest.subject,
    html: digest.html,
    text: digest.text,
  });
  return messageId;
}
