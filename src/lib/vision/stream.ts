import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { parseLiveStreams, signStreamToken } from "./stream-token";

// Live CCTV viewing through a MediaMTX relay.
// Config comes from server environment variables only (see docs/live-stream/README.md):
//   LIVE_STREAMS          JSON map { "<camera id>": "<mediamtx path>" }
//   MEDIAMTX_WEBRTC_URL   e.g. http://localhost:8889   (WHEP endpoint base)
//   MEDIAMTX_HLS_URL      e.g. http://localhost:8888   (HLS fallback base)
//   STREAM_TOKEN_SECRET   random string, 32+ characters
const TOKEN_TTL_SEC = 300;

type AuthedSupabase = SupabaseClient<Database>;

/** Camera ids (from LIVE_STREAMS) that this signed-in user may watch. Demo cameras never qualify. */
async function watchableCameras(
  supabase: AuthedSupabase,
  userId: string,
  ids: string[],
): Promise<{ id: string; organization_id: string; site_id: string }[]> {
  if (!ids.length) return [];
  const [{ data: cameras }, { data: roles }] = await Promise.all([
    supabase.from("cameras").select("id,organization_id,site_id").in("id", ids).limit(100),
    supabase.from("user_roles").select("organization_id").eq("user_id", userId).limit(50),
  ]);
  const orgs = new Set((roles ?? []).map((r) => r.organization_id));
  const allowed: { id: string; organization_id: string; site_id: string }[] = [];
  for (const camera of cameras ?? []) {
    if (!orgs.has(camera.organization_id)) continue;
    const { data: ok } = await supabase.rpc("vision_site_access", {
      org: camera.organization_id,
      site: camera.site_id,
    });
    if (ok) allowed.push(camera);
  }
  return allowed;
}

export const getLiveStreams = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const map = parseLiveStreams(process.env["LIVE_STREAMS"]);
    const configured =
      Object.keys(map).length > 0 &&
      !!process.env["MEDIAMTX_WEBRTC_URL"] &&
      (process.env["STREAM_TOKEN_SECRET"]?.length ?? 0) >= 32;
    if (!configured) return { configured: false, cameraIds: [] as string[] };
    const cameras = await watchableCameras(context.supabase, context.userId, Object.keys(map));
    return { configured: true, cameraIds: cameras.map((c) => c.id) };
  });

export const getStreamToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ cameraId: z.uuid() }))
  .handler(async ({ data, context }) => {
    const map = parseLiveStreams(process.env["LIVE_STREAMS"]);
    const path = map[data.cameraId];
    const webrtc = process.env["MEDIAMTX_WEBRTC_URL"]?.replace(/\/+$/, "");
    const hls = process.env["MEDIAMTX_HLS_URL"]?.replace(/\/+$/, "");
    const secret = process.env["STREAM_TOKEN_SECRET"];
    if (!path || !webrtc || !secret)
      throw new Error("Live stream is not configured for this camera");
    const [camera] = await watchableCameras(context.supabase, context.userId, [data.cameraId]);
    if (!camera) throw new Error("You do not have access to this camera");
    const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL_SEC;
    const token = await signStreamToken(
      { c: data.cameraId, p: path, u: context.userId, exp },
      secret,
    );
    // Record who started watching. audit_log is written with the service role; locally that
    // key is usually absent, so a failed write is logged and does not block viewing.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("audit_log").insert({
        organization_id: camera.organization_id,
        user_id: context.userId,
        entity_id: camera.id,
        action: "stream_viewed",
        detail: { path, expires_at: new Date(exp * 1000).toISOString() },
      });
    } catch (error) {
      console.warn(
        "[live-stream] audit log not written:",
        error instanceof Error ? error.message : error,
      );
    }
    const q = `token=${encodeURIComponent(token)}`;
    return {
      token,
      whepUrl: `${webrtc}/${path}/whep?${q}`,
      hlsUrl: hls ? `${hls}/${path}/index.m3u8?${q}` : null,
      expiresAt: exp * 1000,
    };
  });
