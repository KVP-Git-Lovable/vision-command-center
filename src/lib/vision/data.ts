import { supabase } from "@/integrations/supabase/client";
import { cameraHealth } from "./rules";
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
  // Sample cameras and incidents (demo_image set) that older workspaces copied from the demo
  // are never shown, nor sites that only hold sample cameras.
  const allCameras = cameras.data ?? [],
    sampleCameras = new Set(allCameras.filter((c) => c.demo_image).map((c) => c.id)),
    realSites = new Set(allCameras.filter((c) => !c.demo_image).map((c) => c.site_id));
  return {
    sites: (sites.data ?? []).filter(
      (s) => realSites.has(s.id) || !allCameras.some((c) => c.site_id === s.id),
    ),
    cameras: allCameras
      .filter((c) => !c.demo_image)
      .map((camera) => ({
        ...camera,
        status: cameraHealth(camera.last_frame_at, camera.sampling_interval_sec),
      })),
    detections: detections.data ?? [],
    incidents: (incidents.data ?? []).filter(
      (i) => !i.demo_image && !sampleCameras.has(i.camera_id),
    ),
    assignments: (assignments.data ?? []).filter((a) => !sampleCameras.has(a.camera_id)),
    priorities: priorities.data?.[0]?.goals ?? {},
    packs: packs.data ?? [],
    primitives: primitives.data ?? [],
  };
}
export type Workspace = Awaited<ReturnType<typeof readWorkspace>>;
