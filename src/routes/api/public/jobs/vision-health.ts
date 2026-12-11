import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/vision-health")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const [{ data: health, error: healthError }, { data: escalated, error: escalationError }] =
          await Promise.all([
            supabaseAdmin.rpc("vision_refresh_camera_health"),
            supabaseAdmin.rpc("vision_escalate_all_due"),
          ]);
        if (healthError || escalationError) {
          console.error("Vision health job", healthError?.message, escalationError?.message);
          return Response.json({ error: "Vision health check failed" }, { status: 500 });
        }
        return Response.json({ health, escalated: escalated ?? 0 });
      },
    },
  },
});
