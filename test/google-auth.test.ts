import { beforeAll, describe, expect, it } from "vitest";
import { createSignedJwt, pemToDer } from "../src/google-auth";

const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
let publicKey: CryptoKey;
let der: Uint8Array;
let pem: string;

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    { ...algorithm, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  publicKey = pair.publicKey;
  der = new Uint8Array((await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer);
  const base64 = btoa(String.fromCharCode(...der));
  pem = `-----BEGIN PRIVATE KEY-----\n${base64.match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----\n`;
});

describe("pemToDer", () => {
  it.each([
    ["real newlines", (key: string) => key],
    ["escaped newlines from the JSON key file", (key: string) => key.replace(/\n/g, "\\n")],
    ["CRLF line endings", (key: string) => key.replace(/\n/g, "\r\n")],
    ["escaped CRLF", (key: string) => key.replace(/\n/g, "\\r\\n")],
    ["surrounding quotes and spaces", (key: string) => ` "${key.replace(/\n/g, "\\n")}" `],
  ])("reads a key with %s", (_name, format) => {
    expect(pemToDer(format(pem))).toEqual(der);
  });

  it("explains what is wrong with a key it cannot use", () => {
    expect(() => pemToDer("")).toThrow("no complete BEGIN/END");
    expect(() => pemToDer(pem.slice(0, 200))).toThrow("no complete BEGIN/END");
    expect(() => pemToDer(pem.replaceAll("PRIVATE KEY", "RSA PRIVATE KEY"))).toThrow("PKCS#1");
    expect(() => pemToDer("-----BEGIN PRIVATE KEY-----\n***\n-----END PRIVATE KEY-----")).toThrow("not valid base64");
  });
});

describe("createSignedJwt", () => {
  it("signs the claims Google expects with RS256", async () => {
    const jwt = await createSignedJwt("bot@example.iam.gserviceaccount.com", pem.replace(/\n/g, "\\n"), 1_800_000_000);
    expect(jwt).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
    const [header = "", claims = "", signature = ""] = jwt.split(".");
    const decode = (part: string) => atob(part.replace(/-/g, "+").replace(/_/g, "/"));

    expect(JSON.parse(decode(header))).toEqual({ alg: "RS256", typ: "JWT" });
    expect(JSON.parse(decode(claims))).toEqual({
      iss: "bot@example.iam.gserviceaccount.com",
      scope: "https://www.googleapis.com/auth/webmasters.readonly",
      aud: "https://oauth2.googleapis.com/token",
      iat: 1_800_000_000,
      exp: 1_800_003_600,
    });
    const signatureBytes = Uint8Array.from(decode(signature), (char) => char.charCodeAt(0));
    const signed = new TextEncoder().encode(`${header}.${claims}`);
    expect(await crypto.subtle.verify(algorithm.name, publicKey, signatureBytes, signed)).toBe(true);
  });
});
