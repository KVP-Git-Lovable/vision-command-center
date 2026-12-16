import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { authenticateRelay } from "@/lib/vision/relay-auth.server";

const payloadSchema = z.object({
  cameraId: z.uuid(),
  frame: z
    .string()
    .max(5_000_000)
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/),
  capturedAt: z.iso.datetime().optional(),
  /** Sent by the relay when movement was seen in a camera's watched area (e.g. a door). */
  urgent: z.boolean().optional(),
});

export const Route = createFileRoute("/api/public/ingest")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const gateway = await authenticateRelay(
          supabaseAdmin,
          request.headers.get("x-ingest-secret"),
        );
        if (!gateway) return Response.json({ error: "Unauthorized" }, { status: 401 });
        await supabaseAdmin
          .from("edge_gateways")
          .update({ last_seen_at: new Date().toISOString() })
          .eq("id", gateway.id);
        try {
          const payload = payloadSchema.parse(await request.json());
          let query = supabaseAdmin
            .from("cameras")
            .select("id")
            .eq("id", payload.cameraId)
            .eq("organization_id", gateway.organization_id)
            .eq("site_id", gateway.site_id);
          if (gateway.key_scope === "camera") query = query.eq("gateway_id", gateway.id);
          const { data: camera } = await query.maybeSingle();
          if (!camera) {
            const reason = "Camera is not part of this relay site";
            await supabaseAdmin
              .from("edge_gateways")
              .update({ last_rejection_reason: reason })
              .eq("id", gateway.id);
            return Response.json({ error: reason }, { status: 403 });
          }
          const { analyzeCamera } = await import("@/lib/vision/analysis.server");
          const result = await analyzeCamera(supabaseAdmin, payload.cameraId, payload.frame, null, {
            urgent: payload.urgent === true,
          });
          await supabaseAdmin
            .from("edge_gateways")
            .update({ last_rejection_reason: null })
            .eq("id", gateway.id);
          await supabaseAdmin.rpc("vision_escalate_all_due");
          return Response.json(result);
        } catch (error) {
          if (error instanceof z.ZodError) {
            return Response.json({ error: "Invalid camera frame" }, { status: 400 });
          }
          console.error("Relay frame analysis", error instanceof Error ? error.message : error);
          return Response.json({ error: "Frame could not be analyzed" }, { status: 502 });
        }
      },
    },
  },
});
