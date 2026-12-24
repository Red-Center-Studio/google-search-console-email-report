import { fetchWithRetry } from "./http";
import type { Digest, Env } from "./types";

/** Sends the digest and returns Brevo's message id. A retry could send twice, which beats a missing digest. */
export async function sendWithBrevo(env: Env, digest: Digest, senderName: string, to: string[]): Promise<string> {
  const response = await fetchWithRetry("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env.BREVO_API_KEY?.trim() ?? "", "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: senderName, email: env.DIGEST_FROM_EMAIL.trim() },
      to: to.map((email) => ({ email })),
      subject: digest.subject,
      htmlContent: digest.html,
      textContent: digest.text,
    }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Brevo refused the email (${response.status}): ${text.slice(0, 300)}`);
  return (JSON.parse(text) as { messageId?: string }).messageId ?? "";
}
