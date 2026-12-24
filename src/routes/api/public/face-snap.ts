import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { authenticateRelay } from "@/lib/vision/relay-auth.server";
import { FACE_LOG_PRIMITIVE, faceSnapsFolder } from "@/lib/vision/faces";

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
 * Older relays send a picture of each face they could not recognise. Those
 * pictures are no longer kept: the request is accepted and discarded, and any
 * pictures saved earlier for the camera are deleted.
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
        // Walk-in pictures are switched off: store nothing, and delete any
        // that an earlier version saved.
        const folder = faceSnapsFolder(camera);
        const { data: files } = await supabaseAdmin.storage
          .from("baselines")
          .list(folder, { limit: 1000 });
        const saved = (files ?? []).map((f) => `${folder}/${f.name}`);
        if (saved.length) await supabaseAdmin.storage.from("baselines").remove(saved);
        return Response.json({ ok: true, stored: false });
      },
    },
  },
});
