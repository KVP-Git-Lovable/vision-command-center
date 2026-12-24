import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { MAX_ALLOWED_FACES, faceFileName, faceFromFileName, facesFolder } from "./faces";

const cameraInput = z.object({ cameraId: z.uuid() });

/** The camera, when the signed-in person may manage its organization's detections. */
async function managedCamera(supabase: SupabaseClient<Database>, cameraId: string) {
  const { data: camera } = await supabase
    .from("cameras")
    .select("id,organization_id,site_id,last_snapshot_path,last_frame_at")
    .eq("id", cameraId)
    .single();
  if (!camera) throw new Error("Camera unavailable");
  const { data: allowed } = await supabase.rpc("vision_can_manage", {
    org: camera.organization_id,
    safety: true,
  });
  if (!allowed) throw new Error("Administrator or safety lead access required");
  return camera;
}

async function listFaces(camera: { organization_id: string; site_id: string; id: string }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const folder = facesFolder(camera);
  const { data: files, error } = await supabaseAdmin.storage
    .from("baselines")
    .list(folder, { limit: 50, sortBy: { column: "created_at", order: "asc" } });
  if (error) throw new Error(error.message);
  const faces = [];
  for (const file of files ?? []) {
    const face = faceFromFileName(file.name);
    if (!face) continue;
    const { data: signed } = await supabaseAdmin.storage
      .from("baselines")
      .createSignedUrl(`${folder}/${file.name}`, 600);
    faces.push({
      ...face,
      file: file.name,
      url: signed?.signedUrl ?? null,
      addedAt: file.created_at ?? null,
    });
  }
  return faces;
}

export const listAllowedFaces = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(cameraInput)
  .handler(async ({ data, context }) => {
    const camera = await managedCamera(context.supabase, data.cameraId);
    return listFaces(camera);
  });

export const addAllowedFace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    cameraInput.extend({
      name: z.string().trim().min(2).max(60),
      /** A JPEG data URL (upload or webcam), or omitted to use the camera's latest picture. */
      photo: z
        .string()
        .max(4_000_000)
        .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/)
        .optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const camera = await managedCamera(context.supabase, data.cameraId);
    const existing = await listFaces(camera);
    if (existing.length >= MAX_ALLOWED_FACES) {
      throw new Error(`At most ${MAX_ALLOWED_FACES} photos per camera`);
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let bytes: Uint8Array;
    if (data.photo) {
      bytes = Uint8Array.from(atob(data.photo.split(",")[1] ?? ""), (c) => c.charCodeAt(0));
    } else {
      if (!camera.last_snapshot_path) throw new Error("This camera has not sent a picture yet");
      const { data: latest, error: latestError } = await supabaseAdmin.storage
        .from("incident-snapshots")
        .download(camera.last_snapshot_path);
      if (latestError || !latest) throw new Error("The camera's latest picture is unavailable");
      bytes = new Uint8Array(await latest.arrayBuffer());
    }
    const path = `${facesFolder(camera)}/${faceFileName(crypto.randomUUID(), data.name)}`;
    const { error } = await supabaseAdmin.storage
      .from("baselines")
      .upload(path, bytes, { contentType: "image/jpeg" });
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("audit_log").insert({
      organization_id: camera.organization_id,
      user_id: context.userId,
      entity_id: camera.id,
      action: "allowed_face_added",
      detail: { name: data.name, source: data.photo ? "photo" : "camera" },
    });
    return listFaces(camera);
  });

export const removeAllowedFace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    cameraInput.extend({ file: z.string().regex(/^[A-Za-z0-9-]+__[A-Za-z0-9._-]+\.jpg$/) }),
  )
  .handler(async ({ data, context }) => {
    const camera = await managedCamera(context.supabase, data.cameraId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.storage
      .from("baselines")
      .remove([`${facesFolder(camera)}/${data.file}`]);
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("audit_log").insert({
      organization_id: camera.organization_id,
      user_id: context.userId,
      entity_id: camera.id,
      action: "allowed_face_removed",
      detail: { name: faceFromFileName(data.file)?.name ?? data.file },
    });
    return listFaces(camera);
  });

/** The camera's latest picture, to check before saving it as an allowed person. */
export const latestCameraPicture = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(cameraInput)
  .handler(async ({ data, context }) => {
    const camera = await managedCamera(context.supabase, data.cameraId);
    if (!camera.last_snapshot_path) return { url: null, at: null };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed } = await supabaseAdmin.storage
      .from("incident-snapshots")
      .createSignedUrl(camera.last_snapshot_path, 300);
    // The file keeps the same name, so add the picture time to skip cached copies.
    const url = signed?.signedUrl
      ? `${signed.signedUrl}&v=${encodeURIComponent(camera.last_frame_at ?? "")}`
      : null;
    return { url, at: camera.last_frame_at };
  });

/** Allowed-people photos for an incident's reference panel; any member who can see the camera. */
export const viewAllowedFaces = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(cameraInput)
  .handler(async ({ data, context }) => {
    const { data: camera } = await context.supabase
      .from("cameras")
      .select("id,organization_id,site_id")
      .eq("id", data.cameraId)
      .single();
    if (!camera) return [];
    return listFaces(camera);
  });
