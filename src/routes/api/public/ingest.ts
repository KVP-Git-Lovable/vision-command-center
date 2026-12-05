import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
export const Route = createFileRoute("/api/public/ingest")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const secret = request.headers.get("x-ingest-secret");
          if (!secret || secret.length < 32) return new Response("Unauthorized", { status: 401 });
          const hash = Array.from(
            new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret))),
          )
            .map((x) => x.toString(16).padStart(2, "0"))
            .join("");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: gateway } = await supabaseAdmin
            .from("edge_gateways")
            .select("*")
            .eq("ingest_secret_hash", hash)
            .eq("revoked", false)
            .limit(1)
            .maybeSingle();
          if (!gateway) return new Response("Unauthorized", { status: 401 });
          const payload = z
            .object({
              cameraId: z.uuid(),
              frame: z
                .string()
                .max(5_000_000)
                .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/),
            })
            .parse(await request.json());
          const { data: camera } = await supabaseAdmin
            .from("cameras")
            .select("id")
            .eq("id", payload.cameraId)
            .eq("gateway_id", gateway.id)
            .eq("organization_id", gateway.organization_id)
            .eq("site_id", gateway.site_id)
            .single();
          if (!camera) return new Response("Camera not assigned to gateway", { status: 403 });
          const { analyzeCamera } = await import("@/lib/vision/analysis.server");
          const result = await analyzeCamera(supabaseAdmin, payload.cameraId, payload.frame, null);
          await supabaseAdmin
            .from("edge_gateways")
            .update({ last_seen_at: new Date().toISOString() })
            .eq("id", gateway.id);
          return Response.json(result);
        } catch (error) {
          console.error(error);
          return Response.json({ error: "Frame could not be analyzed" }, { status: 400 });
        }
      },
    },
  },
});
