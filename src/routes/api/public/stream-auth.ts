import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { verifyStreamToken } from "@/lib/vision/stream-token";

// MediaMTX external HTTP authentication (authMethod: http).
// MediaMTX POSTs here before every publish or read; 2xx allows it, anything else refuses it.
// - read / playback: needs a viewer token from getStreamToken for exactly this path.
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

const deny = () => new Response("Unauthorized", { status: 401 });

export const Route = createFileRoute("/api/public/stream-auth")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const req = body.parse(await request.json());
          if (req.action === "read" || req.action === "playback") {
            const fromQuery = new URLSearchParams(req.query).get("token");
            const claims = await verifyStreamToken(
              req.token || fromQuery,
              process.env["STREAM_TOKEN_SECRET"],
              req.path,
            );
            return claims ? new Response(null, { status: 200 }) : deny();
          }
          if (req.action === "publish") {
            const user = process.env["MEDIAMTX_PUBLISH_USER"],
              pass = process.env["MEDIAMTX_PUBLISH_PASS"];
            if (user && pass)
              return sameText(req.user, user) && sameText(req.password, pass)
                ? new Response(null, { status: 200 })
                : deny();
            const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.ip);
            return local ? new Response(null, { status: 200 }) : deny();
          }
          return deny();
        } catch {
          return deny();
        }
      },
    },
  },
});
