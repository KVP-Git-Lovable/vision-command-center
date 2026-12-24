import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { authenticateRelay } from "@/lib/vision/relay-auth.server";
import {
  FACE_LOG_PRIMITIVE,
  FACE_SNAP_KEEP_MS,
  MAX_FACE_SNAPS,
  faceSnapFileName,
  faceSnapFromFileName,
  faceSnapsFolder,
} from "@/lib/vision/faces";

const payloadSchema = z.object({
  cameraId: z.uuid(),
  seenAt: z.iso.datetime(),
  facePx: z.number().min(1).max(10000),
  nearest: z.string().max(80).optional(),
  distance: z.number().min(0).max(10).optional(),
  snapshot: z
    .string()
    .max(1_000_000)
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/),
});

/**
 * A face the relay saw at a camera with an "Arrivals and exits" rule but could
 * not recognise. Kept for two hours (newest MAX_FACE_SNAPS) for the Known
 * people "From camera" panel, so a person can be added right after walking in.
 */
export const Route = createFileRoute("/api/public/face-snap")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const gateway = await authenticateRelay(
          supabaseAdmin,
          request.headers.get("x-ingest-secret"),
        );
        if (!gateway) return Response.json({ error: "Unauthorized" }, { status: 401 });
        let payload: z.infer<typeof payloadSchema>;
        try {
          payload = payloadSchema.parse(await request.json());
        } catch {
          return Response.json({ error: "Invalid face snap" }, { status: 400 });
        }
        let query = supabaseAdmin
          .from("cameras")
          .select("id,organization_id,site_id")
          .eq("id", payload.cameraId)
          .eq("organization_id", gateway.organization_id)
          .eq("site_id", gateway.site_id);
        if (gateway.key_scope === "camera") query = query.eq("gateway_id", gateway.id);
        const { data: camera } = await query.maybeSingle();
        if (!camera) {
          return Response.json({ error: "Camera is not part of this relay site" }, { status: 403 });
        }
        const { data: links } = await supabaseAdmin
          .from("camera_detections")
          .select("detection_id, detections!inner(primitive,is_active)")
          .eq("camera_id", camera.id)
          .eq("detections.primitive", FACE_LOG_PRIMITIVE)
          .eq("detections.is_active", true)
          .limit(1);
        if (!links?.length) {
          return Response.json(
            { error: "Arrivals and exits is not switched on for this camera" },
            { status: 409 },
          );
        }
        const folder = faceSnapsFolder(camera);
        const bytes = Uint8Array.from(atob(payload.snapshot.split(",")[1] ?? ""), (c) =>
          c.charCodeAt(0),
        );
        const name = faceSnapFileName(Date.parse(payload.seenAt), payload.facePx);
        const { error } = await supabaseAdmin.storage
          .from("baselines")
          .upload(`${folder}/${name}`, bytes, { contentType: "image/jpeg", upsert: true });
        if (error) return Response.json({ error: error.message }, { status: 500 });
        // Keep only the newest snaps, and none older than FACE_SNAP_KEEP_MS.
        const { data: files } = await supabaseAdmin.storage
          .from("baselines")
          .list(folder, { limit: 200 });
        const oldest = Date.now() - FACE_SNAP_KEEP_MS;
        const old = (files ?? [])
          .filter((f) => faceSnapFromFileName(f.name))
          .sort((a, b) => b.name.localeCompare(a.name))
          .filter(
            (f, i) =>
              i >= MAX_FACE_SNAPS || Date.parse(faceSnapFromFileName(f.name)!.seenAt) < oldest,
          )
          .map((f) => `${folder}/${f.name}`);
        if (old.length) await supabaseAdmin.storage.from("baselines").remove(old);
        return Response.json({ ok: true });
      },
    },
  },
});
