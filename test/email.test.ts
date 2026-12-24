import { describe, expect, it, vi } from "vitest";
import { sendDigest } from "../src/email";
import type { Env } from "../src/types";

const digest = { subject: "Subject", html: "<p>Hi</p>", text: "Hi" };

describe("sendDigest", () => {
  const envWith = (to: string) => {
    const send = vi.fn().mockResolvedValue({ messageId: "id-1" });
    return { send, env: { EMAIL: { send }, DIGEST_FROM_EMAIL: "from@example.com", DIGEST_TO_EMAIL: to } as unknown as Env };
  };

  it("sends one email addressed to everyone", async () => {
    const { send, env } = envWith("a@example.com,b@example.com");
    expect(await sendDigest(env, digest)).toBe("id-1");
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0]).toMatchObject({ to: ["a@example.com", "b@example.com"], subject: "Subject" });
  });

  it("sends from the name you chose, or a neutral one", async () => {
    const { send, env } = envWith("a@example.com");
    await sendDigest(env, digest);
    await sendDigest({ ...env, DIGEST_FROM_NAME: " Acme " }, digest);
    expect(send.mock.calls.map(([message]) => message.from.name)).toEqual(["Weekly search report", "Acme"]);
  });

  it("fails loudly when the list has no address", async () => {
    const { send, env } = envWith(" , ");
    await expect(sendDigest(env, digest)).rejects.toThrow("DIGEST_TO_EMAIL");
    expect(send).not.toHaveBeenCalled();
  });
});
