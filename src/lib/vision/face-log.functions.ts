import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  FACE_LOG_ACTION,
  FACE_LOG_PRIMITIVE,
  dayInZone,
  labelPasses,
  summarisePeople,
  type FacePass,
} from "./faces";

type Detail = {
  camera_id?: string;
  person?: string;
  direction?: "in" | "out" | null;
  first_seen_at?: string;
  last_seen_at?: string;
  snapshot_path?: string | null;
};

/**
 * Arrivals and exits for one day, from the cameras the signed-in person can
 * see that have an "Arrivals and exits" rule.
 */
export const listFaceLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
  .handler(async ({ data, context }) => {
    const { data: rules } = await context.supabase
      .from("detections")
      .select("id,is_active")
      .eq("primitive", FACE_LOG_PRIMITIVE)
      .limit(100);
    const ruleIds = (rules ?? []).map((r) => r.id);
    const { data: links } = ruleIds.length
      ? await context.supabase
          .from("camera_detections")
          .select("camera_id")
          .in("detection_id", ruleIds)
          .limit(200)
      : { data: [] as { camera_id: string }[] };
    const cameraIds = [...new Set((links ?? []).map((l) => l.camera_id))];
    const { data: cameras } = cameraIds.length
      ? await context.supabase
          .from("cameras")
          .select("id,name,site_id,organization_id")
          .in("id", cameraIds)
      : { data: [] as { id: string; name: string; site_id: string; organization_id: string }[] };
    const empty = {
      day: data.day,
      ruleActive: (rules ?? []).some((r) => r.is_active),
      cameras: (cameras ?? []).map((c) => ({ id: c.id, name: c.name })),
      passes: [],
      people: [],
    };
    if (!cameras?.length) return empty;
    const { data: sites } = await context.supabase
      .from("sites")
      .select("id,timezone")
      .in("id", [...new Set(cameras.map((c) => c.site_id))]);
    const zoneOf = new Map((sites ?? []).map((s) => [s.id, s.timezone ?? "Asia/Kolkata"]));
    const cameraById = new Map(cameras.map((c) => [c.id, c]));

    // The day is in each site's own time zone; look a day either side in UTC and filter.
    const from = new Date(`${data.day}T00:00:00Z`);
    from.setUTCDate(from.getUTCDate() - 1);
    const to = new Date(`${data.day}T00:00:00Z`);
    to.setUTCDate(to.getUTCDate() + 2);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("audit_log")
      .select("id,entity_id,created_at,detail")
      .eq("action", FACE_LOG_ACTION)
      .in(
        "entity_id",
        cameras.map((c) => c.id),
      )
      .gte("created_at", from.toISOString())
      .lt("created_at", to.toISOString())
      .order("created_at", { ascending: true })
      .limit(2000);
    if (error) throw new Error(error.message);

    const passes: (FacePass & { cameraName: string; snapshotPath: string | null })[] = [];
    for (const row of rows ?? []) {
      const camera = cameraById.get(row.entity_id ?? "");
      const detail = (row.detail ?? {}) as Detail;
      if (!camera || !detail.person) continue;
      const at = detail.first_seen_at ?? row.created_at;
      if (dayInZone(at, zoneOf.get(camera.site_id) ?? "Asia/Kolkata") !== data.day) continue;
      passes.push({
        id: row.id,
        person: detail.person,
        cameraId: camera.id,
        cameraName: camera.name,
        at,
        lastSeenAt: detail.last_seen_at ?? at,
        direction: detail.direction ?? null,
        snapshotPath: detail.snapshot_path ?? null,
      });
    }
    const labelled = labelPasses(passes);
    const paths = labelled.map((p) => p.snapshotPath).filter((p): p is string => !!p);
    const urls = new Map<string, string>();
    if (paths.length) {
      const { data: signed } = await supabaseAdmin.storage
        .from("baselines")
        .createSignedUrls(paths, 900);
      for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
    }
    return {
      ...empty,
      passes: labelled
        .map(({ snapshotPath, ...p }) => ({
          ...p,
          snapshotUrl: snapshotPath ? (urls.get(snapshotPath) ?? null) : null,
        }))
        .reverse(),
      people: summarisePeople(labelled),
    };
  });
