import { fetchWithRetry } from "./http";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const LIFETIME_SECONDS = 3600;

/**
 * Turns a PKCS#8 PEM into DER bytes. Accepts real newlines, escaped "\n" (as in the JSON key file),
 * CRLF line endings, and quotes left around the value.
 */
export function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const text = pem.replace(/\\r/g, "").replace(/\\n/g, "\n");
  if (text.includes("-----BEGIN RSA PRIVATE KEY-----")) {
    throw new Error("GSC_PRIVATE_KEY is a PKCS#1 key. Use private_key from the Google JSON key file (PKCS#8).");
  }
  const body = /-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----/.exec(text)?.[1]?.replace(/\s+/g, "");
  if (!body) {
    throw new Error("GSC_PRIVATE_KEY has no complete BEGIN/END PRIVATE KEY block.");
  }
  let binary: string;
  try {
    binary = atob(body);
  } catch {
    throw new Error("GSC_PRIVATE_KEY is not valid base64 between its BEGIN and END lines.");
  }
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function base64Url(data: string | ArrayBuffer): string {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function createSignedJwt(email: string, privateKeyPem: string, nowSeconds: number): Promise<string> {
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(privateKeyPem), algorithm, false, ["sign"]);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(
    JSON.stringify({
      iss: email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: nowSeconds,
      exp: nowSeconds + LIFETIME_SECONDS,
    }),
  );
  const signature = await crypto.subtle.sign(algorithm.name, key, new TextEncoder().encode(`${header}.${claims}`));
  return `${header}.${claims}.${base64Url(signature)}`;
}

/** Exchanges a signed service account JWT for a read-only Search Console access token. */
export async function getAccessToken(email: string, privateKeyPem: string): Promise<string> {
  const assertion = await createSignedJwt(email.trim(), privateKeyPem, Math.floor(Date.now() / 1000));
  const response = await fetchWithRetry(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Google sign-in failed (${response.status}): ${text.slice(0, 300)}`);
  }
  const token = (JSON.parse(text) as { access_token?: string }).access_token;
  if (!token) throw new Error("Google sign-in returned no access token.");
  return token;
}
