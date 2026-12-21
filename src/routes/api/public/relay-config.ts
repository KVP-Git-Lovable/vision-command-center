import { createFileRoute } from "@tanstack/react-router";
import { authenticateRelay } from "@/lib/vision/relay-auth.server";
import {
  FACE_LOG_PRIMITIVE,
  FACE_RULE_PRIMITIVE,
  faceFromFileName,
  facesFolder,
} from "@/lib/vision/faces";

export const Route = createFileRoute("/api/public/relay-config")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const gateway = await authenticateRelay(
          supabaseAdmin,
          request.headers.get("x-ingest-secret"),
        );
        if (!gateway) return Response.json({ error: "Unauthorized" }, { status: 401 });
        let query = supabaseAdmin
          .from("cameras")
          .select("id,name,sampling_interval_sec,monitoring_start,monitoring_end,daily_check_limit")
          .eq("organization_id", gateway.organization_id)
          .eq("site_id", gateway.site_id)
          .order("name")
          .limit(100);
        if (gateway.key_scope === "camera") query = query.eq("gateway_id", gateway.id);
        const [{ data: cameras, error }, { data: site }] = await Promise.all([
          query,
          supabaseAdmin.from("sites").select("timezone").eq("id", gateway.site_id).single(),
        ]);
        if (error) return Response.json({ error: "Configuration unavailable" }, { status: 500 });
        await supabaseAdmin
          .from("edge_gateways")
          .update({ last_seen_at: new Date().toISOString(), last_rejection_reason: null })
          .eq("id", gateway.id);
        // Cameras with an active face rule (allowed people, or the arrivals and
        // exits log) get short-lived links to the photos of the people on their
        // list; the relay matches faces on site.
        const ids = (cameras ?? []).map((c) => c.id);
        const { data: faceRules } = await supabaseAdmin
          .from("detections")
          .select("id,primitive")
          .eq("organization_id", gateway.organization_id)
          .in("primitive", [FACE_RULE_PRIMITIVE, FACE_LOG_PRIMITIVE])
          .eq("is_active", true)
          .limit(100);
        const ruleIds = (faceRules ?? []).map((r) => r.id);
        const { data: faceLinks } =
          ids.length && ruleIds.length
            ? await supabaseAdmin
                .from("camera_detections")
                .select("camera_id,detection_id")
                .in("camera_id", ids)
                .in("detection_id", ruleIds)
            : { data: [] as { camera_id: string; detection_id: string }[] };
        const primitiveOf = new Map((faceRules ?? []).map((r) => [r.id, r.primitive]));
        const checkCameras = new Set<string>();
        const logCameras = new Set<string>();
        for (const link of faceLinks ?? []) {
          if (primitiveOf.get(link.detection_id) === FACE_LOG_PRIMITIVE)
            logCameras.add(link.camera_id);
          else checkCameras.add(link.camera_id);
        }
        const withFaces = await Promise.all(
          (cameras ?? []).map(async (c) => {
            if (!checkCameras.has(c.id) && !logCameras.has(c.id)) return c;
            const folder = facesFolder({
              organization_id: gateway.organization_id,
              site_id: gateway.site_id,
              id: c.id,
            });
            const { data: files } = await supabaseAdmin.storage
              .from("baselines")
              .list(folder, { limit: 20 });
            const allowed = [];
            for (const file of files ?? []) {
              const face = faceFromFileName(file.name);
              if (!face) continue;
              const { data: signed } = await supabaseAdmin.storage
                .from("baselines")
                .createSignedUrl(`${folder}/${file.name}`, 3600);
              if (signed?.signedUrl)
                allowed.push({ id: face.id, name: face.name, url: signed.signedUrl });
            }
            return {
              ...c,
              allowed_faces: allowed,
              face_check: checkCameras.has(c.id),
              face_log: logCameras.has(c.id),
            };
          }),
        );
        return Response.json(
          { timezone: site?.timezone ?? "Asia/Kolkata", cameras: withFaces },
          { headers: { "cache-control": "no-store" } },
        );
      },
    },
  },
});
