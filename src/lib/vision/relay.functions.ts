import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const organizationSite = z.object({ organizationId: z.uuid(), siteId: z.uuid() });

async function secretAndHash() {
  const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret))),
  )
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
  return { secret, hash };
}

async function authorizeSite(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  siteId: string,
  safety = false,
) {
  const { data: allowed } = await supabase.rpc("vision_can_manage", {
    org: organizationId,
    safety,
  });
  if (!allowed) throw new Error(safety ? "Safety lead access required" : "Administrator access required");
  const { data: site } = await supabase
    .from("sites")
    .select("id")
    .eq("id", siteId)
    .eq("organization_id", organizationId)
    .single();
  if (!site) throw new Error("Site does not belong to this workspace");
}

export const provisionSiteRelay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    organizationSite.extend({
      cameraNames: z.array(z.string().trim().min(2).max(80)).max(10).default([]),
    }),
  )
  .handler(async ({ data, context }) => {
    await authorizeSite(context.supabase, data.organizationId, data.siteId);
    if (data.cameraNames.length) {
      const { error } = await context.supabase.from("cameras").insert(
        data.cameraNames.map((name) => ({
          organization_id: data.organizationId,
          site_id: data.siteId,
          name,
          source_type: "rtsp_agent",
          sampling_interval_sec: 5,
          status: "offline",
          zone_notes: "Automotive pilot monitoring zone",
        })),
      );
      if (error) throw new Error(error.message);
    }

    const { secret, hash } = await secretAndHash();
    const { data: existing } = await context.supabase
      .from("edge_gateways")
      .select("id")
      .eq("organization_id", data.organizationId)
      .eq("site_id", data.siteId)
      .eq("key_scope", "site")
      .eq("revoked", false)
      .maybeSingle();
    const values = {
      ingest_secret_hash: hash,
      last_rejection_reason: null,
      name: "Vision Relay",
      key_scope: "site",
      revoked: false,
    };
    const result = existing
      ? await context.supabase
          .from("edge_gateways")
          .update(values)
          .eq("id", existing.id)
          .select("id")
          .single()
      : await context.supabase
          .from("edge_gateways")
          .insert({
            ...values,
            organization_id: data.organizationId,
            site_id: data.siteId,
          })
          .select("id")
          .single();
    if (result.error || !result.data) throw new Error(result.error?.message ?? "Relay key failed");
    const gatewayId = result.data.id;
    const { error: bindError } = await context.supabase
      .from("cameras")
      .update({ gateway_id: gatewayId })
      .eq("organization_id", data.organizationId)
      .eq("site_id", data.siteId);
    if (bindError) throw new Error(bindError.message);
    const { data: cameras, error: cameraError } = await context.supabase
      .from("cameras")
      .select("id,name,sampling_interval_sec,monitoring_start,monitoring_end,daily_check_limit")
      .eq("organization_id", data.organizationId)
      .eq("site_id", data.siteId)
      .order("name")
      .limit(100);
    if (cameraError) throw new Error(cameraError.message);
    await context.supabase.from("audit_log").insert({
      organization_id: data.organizationId,
      user_id: context.userId,
      entity_id: gatewayId,
      action: existing ? "relay_key_rotated" : "relay_key_created",
      detail: { cameras_added: data.cameraNames.length },
    });
    return { secret, gatewayId, cameras: cameras ?? [] };
  });

export const listSiteRelays = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ organizationId: z.uuid() }))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("vision_can_manage", {
      org: data.organizationId,
      safety: false,
    });
    if (!allowed) return [];
    const { data: relays, error } = await context.supabase
      .from("edge_gateways")
      .select("id,site_id,name,key_scope,last_seen_at,last_rejection_reason,revoked")
      .eq("organization_id", data.organizationId)
      .eq("key_scope", "site")
      .order("last_seen_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return relays ?? [];
  });

export const revokeSiteRelay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ organizationId: z.uuid(), gatewayId: z.uuid() }))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("vision_can_manage", {
      org: data.organizationId,
      safety: false,
    });
    if (!allowed) throw new Error("Administrator access required");
    const { error } = await context.supabase
      .from("edge_gateways")
      .update({ revoked: true })
      .eq("id", data.gatewayId)
      .eq("organization_id", data.organizationId)
      .eq("key_scope", "site");
    if (error) throw new Error(error.message);
    await context.supabase.from("audit_log").insert({
      organization_id: data.organizationId,
      user_id: context.userId,
      entity_id: data.gatewayId,
      action: "relay_key_revoked",
    });
    return { revoked: true };
  });

const templateSchema = z.object({
  name: z.string().min(2).max(120),
  primitive: z.enum(["person", "vehicle", "ppe", "fire_smoke", "object_left", "crowd_queue", "baseline_change"]),
  goal: z.enum(["safety", "security", "operations", "compliance", "customer_experience"]),
  impact: z.number().min(1).max(5),
  description: z.string().max(2000).optional(),
  zone: z.string().max(500).optional(),
  exclusions: z.string().max(2000).optional(),
});

export const applyIndustryPack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(organizationSite.extend({ packId: z.string().min(2).max(40) }))
  .handler(async ({ data, context }) => {
    await authorizeSite(context.supabase, data.organizationId, data.siteId, true);
    const [{ data: pack }, { data: cameras }, { data: existing }] = await Promise.all([
      context.supabase.from("industry_packs").select("templates").eq("id", data.packId).single(),
      context.supabase
        .from("cameras")
        .select("id")
        .eq("organization_id", data.organizationId)
        .eq("site_id", data.siteId)
        .limit(100),
      context.supabase
        .from("detections")
        .select("id,name")
        .eq("organization_id", data.organizationId)
        .limit(100),
    ]);
    if (!pack) throw new Error("Industry pack unavailable");
    if (!cameras?.length) throw new Error("Add cameras to this site first");
    const templates = z.array(templateSchema).max(20).parse(pack.templates);
    const names = new Set((existing ?? []).map((d) => d.name));
    const missing = templates.filter((t) => !names.has(t.name));
    if (missing.length) {
      const { error } = await context.supabase.from("detections").insert(
        missing.map((t) => ({
          organization_id: data.organizationId,
          name: t.name,
          goal: t.goal,
          primitive: t.primitive,
          impact: t.impact,
          description: t.description ?? "",
          zone: t.zone ?? "",
          exclusions: t.exclusions ?? "",
          mode: "shadow",
        })),
      );
      if (error) throw new Error(error.message);
    }
    const { data: detections, error: detectionError } = await context.supabase
      .from("detections")
      .select("id,name")
      .eq("organization_id", data.organizationId)
      .in("name", templates.map((t) => t.name))
      .limit(20);
    if (detectionError) throw new Error(detectionError.message);
    const assignments = (detections ?? []).flatMap((d) =>
      cameras.map((c) => ({ camera_id: c.id, detection_id: d.id, organization_id: data.organizationId })),
    );
    const { error: assignmentError } = await context.supabase
      .from("camera_detections")
      .upsert(assignments, { onConflict: "camera_id,detection_id", ignoreDuplicates: true });
    if (assignmentError) throw new Error(assignmentError.message);
    return { detections: detections?.length ?? 0, cameras: cameras.length, added: missing.length };
  });
