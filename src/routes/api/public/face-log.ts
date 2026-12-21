import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { authenticateRelay } from "@/lib/vision/relay-auth.server";
import { FACE_LOG_ACTION, FACE_LOG_PRIMITIVE, dayInZone, labelPasses } from "@/lib/vision/faces";

const payloadSchema = z.object({
  cameraId: z.uuid(),
  person: z.string().trim().min(1).max(80),
  firstSeenAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  direction: z.enum(["in", "out"]).nullable(),
  movement: z.string().max(40).nullable().optional(),
  sightings: z.number().int().min(1).max(100000).optional(),
  distance: z.number().min(0).max(10).optional(),
  snapshot: z
    .string()
    .max(5_000_000)
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/)
    .optional(),
});

/**
 * One pass of a known person at a camera with an "Arrivals and exits" rule,
 * sent by the on-site relay. Each pass becomes an incident ("Ansel arrived"),
 * recorded as resolved so it never escalates or waits for review.
 */
export const Route = createFileRoute("/api/public/face-log")({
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
          return Response.json({ error: "Invalid face log entry" }, { status: 400 });
        }
        let query = supabaseAdmin
          .from("cameras")
          .select("id,name,organization_id,site_id")
          .eq("id", payload.cameraId)
          .eq("organization_id", gateway.organization_id)
          .eq("site_id", gateway.site_id);
        if (gateway.key_scope === "camera") query = query.eq("gateway_id", gateway.id);
        const { data: camera } = await query.maybeSingle();
        if (!camera) {
          return Response.json({ error: "Camera is not part of this relay site" }, { status: 403 });
        }
        const [{ data: links }, { data: site }] = await Promise.all([
          supabaseAdmin
            .from("camera_detections")
            .select("detection_id, detections!inner(primitive,is_active)")
            .eq("camera_id", camera.id)
            .eq("detections.primitive", FACE_LOG_PRIMITIVE)
            .eq("detections.is_active", true)
            .limit(1),
          supabaseAdmin.from("sites").select("timezone").eq("id", camera.site_id).single(),
        ]);
        if (!links?.length) {
          return Response.json(
            { error: "Arrivals and exits is not switched on for this camera" },
            { status: 409 },
          );
        }
        const timezone = site?.timezone ?? "Asia/Kolkata";
        const detectionId = links[0]!.detection_id;
        let snapshotPath: string | null = null;
        if (payload.snapshot) {
          const bytes = Uint8Array.from(atob(payload.snapshot.split(",")[1] ?? ""), (c) =>
            c.charCodeAt(0),
          );
          const path = `${camera.organization_id}/${camera.site_id}/${camera.id}/${crypto.randomUUID()}.jpg`;
          const { error } = await supabaseAdmin.storage
            .from("incident-snapshots")
            .upload(path, bytes, { contentType: "image/jpeg" });
          if (!error) snapshotPath = path;
        }

        // Arrived or left: the relay's direction when it saw one; otherwise
        // this person's passes today alternate, starting with an arrival.
        const day = dayInZone(payload.firstSeenAt, timezone);
        const { data: earlier } = await supabaseAdmin
          .from("audit_log")
          .select("id,created_at,detail")
          .eq("action", FACE_LOG_ACTION)
          .eq("entity_id", camera.id)
          .gte(
            "created_at",
            new Date(Date.parse(payload.firstSeenAt) - 36 * 3600_000).toISOString(),
          )
          .lt("created_at", payload.firstSeenAt)
          .limit(500);
        const sameDay = (earlier ?? [])
          .map((row) => {
            const d = (row.detail ?? {}) as { person?: string; direction?: "in" | "out" | null };
            return {
              id: row.id,
              person: d.person ?? "",
              cameraId: camera.id,
              at: row.created_at,
              lastSeenAt: row.created_at,
              direction: d.direction ?? null,
            };
          })
          .filter((p) => p.person === payload.person && dayInZone(p.at, timezone) === day);
        const labelled = labelPasses([
          ...sameDay,
          {
            id: "new",
            person: payload.person,
            cameraId: camera.id,
            at: payload.firstSeenAt,
            lastSeenAt: payload.lastSeenAt,
            direction: payload.direction,
          },
        ]);
        const current = labelled.find((p) => p.id === "new")!;
        const verb = current.label === "in" ? "arrived" : "left";
        const how = current.guessed
          ? `Arrived or left is taken from the order of ${payload.person}'s passes today (first = arrived, then alternating).`
          : "Arrived or left is taken from which way the person moved in front of the camera.";
        const { data: incident, error: incidentError } = await supabaseAdmin
          .from("incidents")
          .insert({
            organization_id: camera.organization_id,
            site_id: camera.site_id,
            camera_id: camera.id,
            detection_id: detectionId,
            detected_at: payload.firstSeenAt,
            severity: "low",
            status: "resolved",
            confidence: Math.max(0, Math.min(1, 1 - (payload.distance ?? 0.5))),
            people_count: 1,
            summary: `${payload.person} ${verb} (${camera.name}).`,
            reasoning: `Recognised by face on site by the Vision Relay (match distance ${payload.distance ?? "n/a"}; lower is closer). ${how}`,
            recommended_action: "No action required; logged for attendance.",
            snapshot_path: snapshotPath,
            raw_json: {
              face_log: {
                person: payload.person,
                event: verb,
                guessed: current.guessed,
                first_seen_at: payload.firstSeenAt,
                last_seen_at: payload.lastSeenAt,
                distance: payload.distance ?? null,
                sightings: payload.sightings ?? null,
              },
            },
            risk_score: 0,
          })
          .select("id")
          .single();
        if (incidentError) return Response.json({ error: "Face log unavailable" }, { status: 500 });
        const { error } = await supabaseAdmin.from("audit_log").insert({
          organization_id: camera.organization_id,
          entity_id: camera.id,
          action: FACE_LOG_ACTION,
          created_at: payload.firstSeenAt,
          detail: {
            camera_id: camera.id,
            site_id: camera.site_id,
            person: payload.person,
            direction: payload.direction,
            movement: payload.movement ?? null,
            first_seen_at: payload.firstSeenAt,
            last_seen_at: payload.lastSeenAt,
            sightings: payload.sightings ?? null,
            distance: payload.distance ?? null,
            snapshot_path: snapshotPath,
            incident_id: incident?.id ?? null,
            event: current.label,
          },
        });
        if (error) return Response.json({ error: "Face log unavailable" }, { status: 500 });
        await supabaseAdmin
          .from("edge_gateways")
          .update({ last_seen_at: new Date().toISOString() })
          .eq("id", gateway.id);
        return Response.json({ ok: true });
      },
    },
  },
});
