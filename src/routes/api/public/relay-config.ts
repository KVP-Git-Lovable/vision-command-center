import { createFileRoute } from "@tanstack/react-router";
import { authenticateRelay } from "@/lib/vision/relay-auth.server";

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
        return Response.json(
          { timezone: site?.timezone ?? "Asia/Kolkata", cameras: cameras ?? [] },
          { headers: { "cache-control": "no-store" } },
        );
      },
    },
  },
});
