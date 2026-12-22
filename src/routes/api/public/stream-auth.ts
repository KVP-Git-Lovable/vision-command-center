import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { isRelayReader, verifyStreamToken } from "@/lib/vision/stream-token";

// MediaMTX external HTTP authentication (authMethod: http).
// MediaMTX POSTs here before every publish or read; 2xx allows it, anything else refuses it.
// - read / playback: needs a viewer token from getStreamToken for exactly this path,
//   or (read only) the relay's own login MEDIAMTX_RELAY_USER / MEDIAMTX_RELAY_PASS, for a
//   Vision Relay running next to MediaMTX on the VPS.
// - publish: needs MEDIAMTX_PUBLISH_USER / MEDIAMTX_PUBLISH_PASS. If those are not set,
//   publishing is only accepted from the same machine (local testing).
const body = z.object({
  user: z.string().optional().default(""),
  password: z.string().optional().default(""),
  token: z.string().optional().default(""),
  ip: z.string().optional().default(""),
  action: z.string(),
  path: z.string().optional().default(""),
  protocol: z.string().optional().default(""),
  query: z.string().optional().default(""),
});

function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// The reason is returned in the body: MediaMTX writes it into its log
// ("server replied with code 401: <reason>"), which makes refusals easy to diagnose.
// Reasons never contain secret values.
const deny = (reason: string) => {
  console.warn(`[stream-auth] refused: ${reason}`);
  return new Response(`Unauthorized: ${reason}`, { status: 401 });
};
const env = (name: string) => process.env[name]?.trim() || undefined;

export const Route = createFileRoute("/api/public/stream-auth")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const req = body.parse(await request.json());
          if (
            req.action === "read" &&
            req.user &&
            isRelayReader(
              req.user,
              req.password,
              env("MEDIAMTX_RELAY_USER"),
              env("MEDIAMTX_RELAY_PASS"),
            )
          )
            return new Response(null, { status: 200 });
          if (req.action === "read" || req.action === "playback") {
            const fromQuery = new URLSearchParams(req.query).get("token");
            const token = req.token || fromQuery;
            if (!token) return deny(`${req.action} ${req.path}: no viewer pass`);
            const secret = env("STREAM_TOKEN_SECRET");
            if (!secret || secret.length < 32)
              return deny(
                `${req.action} ${req.path}: STREAM_TOKEN_SECRET missing or under 32 chars`,
              );
            const claims = await verifyStreamToken(token, secret, req.path);
            return claims
              ? new Response(null, { status: 200 })
              : deny(
                  `${req.action} ${req.path}: viewer pass invalid, expired or for another camera`,
                );
          }
          if (req.action === "publish") {
            const user = env("MEDIAMTX_PUBLISH_USER"),
              pass = env("MEDIAMTX_PUBLISH_PASS");
            if (user && pass) {
              if (!sameText(req.user.trim(), user))
                return deny(`publish ${req.path}: user "${req.user}" is not MEDIAMTX_PUBLISH_USER`);
              if (!sameText(req.password.trim(), pass))
                return deny(`publish ${req.path}: password does not match MEDIAMTX_PUBLISH_PASS`);
              return new Response(null, { status: 200 });
            }
            const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.ip);
            return local
              ? new Response(null, { status: 200 })
              : deny(
                  `publish ${req.path}: MEDIAMTX_PUBLISH_USER / _PASS not set on the app server`,
                );
          }
          return deny(`unsupported action "${req.action}"`);
        } catch {
          return deny("bad request body");
        }
      },
    },
  },
});
