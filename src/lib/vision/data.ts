import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { cameraHealth } from "./rules";
export const DEMO_ORG = "10000000-0000-4000-8000-000000000001";
export const getDemo = createServerFn({ method: "GET" }).handler(async () => {
  const url = process.env["SUPABASE_URL"],
    key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Cloud unavailable");
  const client = createClient<Database>(url, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
  return readWorkspace(client, DEMO_ORG);
});
export async function readWorkspace(client: typeof supabase, org: string) {
  const [sites, cameras, detections, incidents, assignments, priorities, packs, primitives] =
    await Promise.all([
      client.from("sites").select("*").eq("organization_id", org).order("name").limit(100),
      client.from("cameras").select("*").eq("organization_id", org).order("name").limit(100),
      client
        .from("detections")
        .select("*")
        .eq("organization_id", org)
        .order("created_at")
        .limit(100),
      client
        .from("incidents")
        .select("*")
        .eq("organization_id", org)
        .order("detected_at", { ascending: false })
        .limit(200),
      client.from("camera_detections").select("*").eq("organization_id", org).limit(500),
      client.from("priority_profiles").select("*").eq("organization_id", org).limit(1),
      client.from("industry_packs").select("*").order("name").limit(10),
      client.from("detection_primitives").select("*").order("name").limit(20),
    ]);
  for (const r of [
    sites,
    cameras,
    detections,
    incidents,
    assignments,
    priorities,
    packs,
    primitives,
  ])
    if (r.error) throw new Error(r.error.message);
  return {
    sites: sites.data ?? [],
    cameras: (cameras.data ?? []).map((camera) =>
      camera.demo_image ? camera : { ...camera, status: cameraHealth(camera.last_frame_at, camera.sampling_interval_sec) },
    ),
    detections: detections.data ?? [],
    incidents: incidents.data ?? [],
    assignments: assignments.data ?? [],
    priorities: priorities.data?.[0]?.goals ?? {},
    packs: packs.data ?? [],
    primitives: primitives.data ?? [],
  };
}
export type Workspace = Awaited<ReturnType<typeof readWorkspace>>;
export const demoOptions = queryOptions({
  queryKey: ["vision", DEMO_ORG],
  queryFn: () => getDemo(),
  staleTime: 30_000,
});
