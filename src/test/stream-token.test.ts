import { describe, expect, it } from "vitest";
import {
  isRelayReader,
  parseLiveStreams,
  signStreamToken,
  verifyStreamToken,
} from "@/lib/vision/stream-token";

const secret = "test-secret-test-secret-test-secret-123";
const now = 1_800_000_000;

describe("live stream tokens", () => {
  it("accepts a fresh token for the same path", async () => {
    const token = await signStreamToken({ c: "cam", p: "test", u: "user", exp: now + 60 }, secret);
    expect(await verifyStreamToken(token, secret, "test", now)).toMatchObject({
      c: "cam",
      u: "user",
    });
  });
  it("rejects another path, an expired token, a wrong secret and tampering", async () => {
    const token = await signStreamToken({ c: "cam", p: "test", u: "user", exp: now + 60 }, secret);
    expect(await verifyStreamToken(token, secret, "other", now)).toBeNull();
    expect(await verifyStreamToken(token, secret, "test", now + 61)).toBeNull();
    expect(await verifyStreamToken(token, `${secret}x`, "test", now)).toBeNull();
    const [body, sig] = token.split(".");
    expect(await verifyStreamToken(`${body}x.${sig}`, secret, "test", now)).toBeNull();
    expect(await verifyStreamToken("", secret, "test", now)).toBeNull();
  });
  it("refuses short secrets", async () => {
    await expect(signStreamToken({ c: "c", p: "p", u: "u", exp: now }, "short")).rejects.toThrow();
  });
  it("parses LIVE_STREAMS and drops bad entries", () => {
    expect(parseLiveStreams('{"a":"test","b":"site1-ch3","c":"bad path!","d":5}')).toEqual({
      a: "test",
      b: "site1-ch3",
    });
    expect(parseLiveStreams("not json")).toEqual({});
    expect(parseLiveStreams(undefined)).toEqual({});
  });
});

describe("relay read login", () => {
  const pass = "relay-pass-0123456789";
  it("accepts only the exact relay user and password", () => {
    expect(isRelayReader("relay", pass, "relay", pass)).toBe(true);
    expect(isRelayReader(" relay ", ` ${pass} `, "relay", pass)).toBe(true);
    expect(isRelayReader("relay", `${pass}x`, "relay", pass)).toBe(false);
    expect(isRelayReader("relay", pass.slice(1), "relay", pass)).toBe(false);
    expect(isRelayReader("other", pass, "relay", pass)).toBe(false);
    expect(isRelayReader("", "", "relay", pass)).toBe(false);
  });
  it("is off unless both values are set and the password is long enough", () => {
    expect(isRelayReader("relay", pass, undefined, pass)).toBe(false);
    expect(isRelayReader("relay", pass, "relay", undefined)).toBe(false);
    expect(isRelayReader("relay", "short", "relay", "short")).toBe(false);
    expect(isRelayReader("", "", "", "")).toBe(false);
  });
});
