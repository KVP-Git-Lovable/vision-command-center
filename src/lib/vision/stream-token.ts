// Short-lived viewer tokens for the MediaMTX live relay.
// Pure Web Crypto (works in Node and Workers). No secrets live here: the signing
// secret is passed in from server-only code (STREAM_TOKEN_SECRET).

export type StreamClaims = {
  /** camera id in this app */
  c: string;
  /** MediaMTX path name, e.g. "test" or "site1-ch3" */
  p: string;
  /** user id that asked to watch */
  u: string;
  /** expiry, unix seconds */
  exp: number;
};

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string) {
  const padded = value
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(data)));
}

function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

export async function signStreamToken(claims: StreamClaims, secret: string) {
  if (!secret || secret.length < 32)
    throw new Error("STREAM_TOKEN_SECRET must be at least 32 characters");
  const body = toBase64Url(encoder.encode(JSON.stringify(claims)));
  const sig = toBase64Url(await hmac(secret, body));
  return `${body}.${sig}`;
}

/** Returns the claims when the token is genuine, unexpired and for this path; otherwise null. */
export async function verifyStreamToken(
  token: string | null | undefined,
  secret: string | undefined,
  path: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<StreamClaims | null> {
  if (!token || !secret || secret.length < 32) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const expected = await hmac(secret, body);
    if (!sameBytes(expected, fromBase64Url(sig))) return null;
    const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as StreamClaims;
    if (typeof claims.exp !== "number" || claims.exp < nowSec) return null;
    if (claims.p !== path) return null;
    return claims;
  } catch {
    return null;
  }
}

/**
 * LIVE_STREAMS maps camera ids to MediaMTX path names, for testing before a
 * stream_path column exists on cameras. Example:
 * LIVE_STREAMS={"30000000-0000-4000-8000-000000000001":"test"}
 */
export function parseLiveStreams(raw: string | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [cameraId, path] of Object.entries(parsed)) {
      if (typeof path === "string" && /^[A-Za-z0-9_\-/]{1,100}$/.test(path)) out[cameraId] = path;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * The Vision Relay can run next to MediaMTX on the VPS and read the camera
 * streams with its own login (MEDIAMTX_RELAY_USER / MEDIAMTX_RELAY_PASS)
 * instead of a viewer pass. Read only: this login can never publish.
 * Both values must be set and the password must be at least 16 characters.
 */
export function isRelayReader(
  user: string,
  password: string,
  relayUser: string | undefined,
  relayPass: string | undefined,
): boolean {
  if (!relayUser || !relayPass || relayPass.length < 16) return false;
  const u = user.trim();
  const p = password.trim();
  let diff = (u.length ^ relayUser.length) | (p.length ^ relayPass.length);
  for (let i = 0; i < Math.max(u.length, relayUser.length); i++)
    diff |= (u.charCodeAt(i) || 0) ^ (relayUser.charCodeAt(i) || 0);
  for (let i = 0; i < Math.max(p.length, relayPass.length); i++)
    diff |= (p.charCodeAt(i) || 0) ^ (relayPass.charCodeAt(i) || 0);
  return diff === 0;
}
