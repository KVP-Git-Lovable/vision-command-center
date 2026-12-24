import type { supabase } from "@/integrations/supabase/client";
import type { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";
import {
  FIRST_LOOK_COST,
  FULL_CHECK_COST,
  aiGate,
  compileFirstLook,
  compilePrompt,
  disposition,
  riskScore,
  scheduleActive,
  verdictSchema,
  windowFraction,
} from "./rules";
import { lovableVision } from "./model.server";
import { FACE_LOG_PRIMITIVE, FACE_RULE_PRIMITIVE, faceOutcome, type FaceReport } from "./faces";

type Camera = Database["public"]["Tables"]["cameras"]["Row"];

function frameBytes(frame: string) {
  const dataPart = frame.split(",")[1];
  if (!dataPart) throw new Error("Invalid frame");
  return Uint8Array.from(atob(dataPart), (c) => c.charCodeAt(0));
}

async function saveLatestFrame(
  admin: typeof supabaseAdmin,
  camera: Camera,
  bytes: Uint8Array,
) {
  const path = `${camera.organization_id}/${camera.site_id}/${camera.id}/latest.jpg`;
  const { error } = await admin.storage
    .from("incident-snapshots")
    .upload(path, bytes, { contentType: "image/jpeg", upsert: true, cacheControl: "0" });
  if (error) throw new Error(error.message);
  await admin
    .from("cameras")
    .update({ last_frame_at: new Date().toISOString(), status: "online", last_snapshot_path: path })
    .eq("id", camera.id);
  return path;
}

async function logCheck(
  admin: typeof supabaseAdmin,
  camera: Camera,
  values: {
    model: string;
    latency_ms?: number;
    cost_estimate?: number | null;
    raw_json?: NonNullable<import("@/integrations/supabase/types").Json>;
    disposition: string;
    stage?: "first_look" | "full";
  },
) {
  const { error } = await admin.from("frame_checks").insert({
    camera_id: camera.id,
    site_id: camera.site_id,
    organization_id: camera.organization_id,
    ...values,
  });
  if (error) throw new Error(error.message);
}

const usageSchema = z.object({
  budget: z.coerce.number(),
  frames: z.coerce.number(),
  camera_cost: z.coerce.number(),
  org_cost: z.coerce.number(),
  cameras: z.coerce.number(),
});

async function recordUsage(
  admin: typeof supabaseAdmin,
  cameraId: string,
  values: { first?: number; full?: number; held?: number; failed?: number; cost?: number },
) {
  const { error } = await admin.rpc("vision_record_usage", {
    p_camera: cameraId,
    p_frames: 1,
    p_first: values.first ?? 0,
    p_full: values.full ?? 0,
    p_held: values.held ?? 0,
    p_failed: values.failed ?? 0,
    p_cost: values.cost ?? 0,
  });
  if (error) throw new Error(error.message);
}

function clearResult(dispositionValue: string, start: number, message: string) {
  return {
    verdict: {
      reasoning: message,
      incident_detected: false,
      matched_detection: null,
      severity: "low" as const,
      people_count: 0,
      confidence: 0,
      summary: message,
      recommended_action: "No action required",
    },
    model: "connectivity",
    cost: 0,
    disposition: dispositionValue,
    incidentId: null,
    emailError: null,
    latencyMs: Date.now() - start,
  };
}

export async function analyzeCamera(
  client: typeof supabase,
  cameraId: string,
  frame: string,
  userId: string | null,
  options: { urgent?: boolean; faces?: FaceReport | undefined } = {},
) {
  const start = Date.now();
  const { data: camera, error } = await client
    .from("cameras")
    .select("*")
    .eq("id", cameraId)
    .single();
  if (error || !camera) throw new Error("Camera unavailable");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const bytes = frameBytes(frame);
  await saveLatestFrame(supabaseAdmin, camera, bytes);

  const [{ data: links }, { data: site }] = await Promise.all([
    client.from("camera_detections").select("detection_id").eq("camera_id", cameraId).limit(100),
    client.from("sites").select("timezone").eq("id", camera.site_id).single(),
  ]);
  const timezone = site?.timezone ?? "Asia/Kolkata";
  if (!scheduleActive(`${camera.monitoring_start}-${camera.monitoring_end}`, new Date(), timezone)) {
    const message = "Camera is outside its monitoring hours";
    await logCheck(supabaseAdmin, camera, {
      model: "schedule",
      cost_estimate: 0,
      disposition: "outside_schedule",
      raw_json: { message },
    });
    await recordUsage(supabaseAdmin, camera.id, {});
    return clearResult("outside_schedule", start, message);
  }
  const { data: usageRaw, error: usageError } = await supabaseAdmin.rpc("vision_usage_today", {
    p_camera: camera.id,
  });
  if (usageError) throw new Error(usageError.message);
  const usage = usageSchema.parse(usageRaw);
  if (usage.frames >= camera.daily_check_limit) {
    const message = "Daily camera check limit reached";
    return clearResult("daily_limit", start, message);
  }

  const ids = (links ?? []).map((l) => l.detection_id);
  if (!ids.length) {
    const message = "Camera connected; assign a detection to begin AI checks";
    await logCheck(supabaseAdmin, camera, {
      model: "connectivity",
      cost_estimate: 0,
      disposition: "unconfigured",
      raw_json: { message },
    });
    await recordUsage(supabaseAdmin, camera.id, {});
    return clearResult("unconfigured", start, message);
  }
  const { data: rows } = await client
    .from("detections")
    .select("*")
    .in("id", ids)
    .eq("is_active", true)
    .limit(100);
  // Arrivals and exits are logged by the relay itself; never ask the AI about them.
  let detections = (rows ?? []).filter(
    (d) => d.primitive !== FACE_LOG_PRIMITIVE && scheduleActive(d.schedule, new Date(), timezone),
  );
  // Face check (allowed people only): the on-site relay compares faces with
  // the allowed photos; the AI model only decides whether a person is present.
  const faceRules = detections.filter((d) => d.primitive === FACE_RULE_PRIMITIVE);
  const face = faceRules.length ? faceOutcome(options.faces) : null;
  if (face?.state === "allowed" || face?.state === "quiet") {
    detections = detections.filter((d) => d.primitive !== FACE_RULE_PRIMITIVE);
    if (!detections.length) {
      await logCheck(supabaseAdmin, camera, {
        model: "face_check",
        cost_estimate: 0,
        disposition: "clear",
        raw_json: { message: face.note, face_check: options.faces ?? null },
      });
      await recordUsage(supabaseAdmin, camera.id, {});
      return clearResult("clear", start, face.note);
    }
  }
  if (!detections.length) {
    const message = "No detections are active in the current schedule";
    await logCheck(supabaseAdmin, camera, {
      model: "schedule",
      cost_estimate: 0,
      disposition: "outside_schedule",
      raw_json: { message },
    });
    await recordUsage(supabaseAdmin, camera.id, {});
    return clearResult("outside_schedule", start, message);
  }

  // Budget gate: a suspected incident awaiting confirmation and a person's own
  // manual check skip the pacing, never the daily stop.
  const manual = userId !== null;
  const { data: lastCheck } = await supabaseAdmin
    .from("frame_checks")
    .select("disposition,checked_at")
    .eq("camera_id", camera.id)
    .order("checked_at", { ascending: false })
    .limit(1);
  const last = lastCheck?.[0];
  const confirming =
    last?.disposition === "pending" && Date.now() - new Date(last.checked_at).getTime() < 120_000;
  const skipFirstLook = manual || confirming || face?.state === "stranger";
  const gate = aiGate({
    budget: usage.budget,
    cameras: usage.cameras,
    orgSpend: usage.org_cost,
    cameraSpend: usage.camera_cost,
    windowFraction: windowFraction(camera.monitoring_start, camera.monitoring_end, new Date(), timezone),
    nextCost: skipFirstLook ? FULL_CHECK_COST : FIRST_LOOK_COST,
    // Movement in a watched area (e.g. a door) is checked at once: it skips the
    // even pacing but never the daily budget stop.
    priority: skipFirstLook || options.urgent === true,
  });
  if (gate !== "ok") {
    await recordUsage(supabaseAdmin, camera.id, { held: 1 });
    return clearResult(
      gate,
      start,
      gate === "budget_reached"
        ? "Daily AI budget reached; AI checks resume tomorrow"
        : "Picture received; next AI check is paced to stay within the daily budget",
    );
  }

  let firstLookCost = 0;
  if (!skipFirstLook) {
    let look: Awaited<ReturnType<typeof lovableVision.firstLook>>;
    try {
      look = await lovableVision.firstLook(compileFirstLook(detections, camera.zone_notes), frame);
    } catch (error) {
      await logCheck(supabaseAdmin, camera, {
        model: "openai/gpt-6-astra",
        latency_ms: Date.now() - start,
        cost_estimate: null,
        disposition: "model_error",
        stage: "first_look",
        raw_json: { error: "Vision first look failed" },
      });
      await recordUsage(supabaseAdmin, camera.id, { failed: 1 });
      throw error;
    }
    firstLookCost = look.cost ?? FIRST_LOOK_COST;
    if (!look.suspicious) {
      await logCheck(supabaseAdmin, camera, {
        model: look.model,
        latency_ms: Date.now() - start,
        cost_estimate: firstLookCost,
        disposition: "clear",
        stage: "first_look",
        raw_json: { first_look: look.reason, ...(face ? { face_check: options.faces ?? null } : {}) },
      });
      await recordUsage(supabaseAdmin, camera.id, { first: 1, cost: firstLookCost });
      return {
        ...clearResult("clear", start, look.reason),
        model: look.model,
        cost: firstLookCost,
      };
    }
  }

  let baseline: string | undefined;
  if (camera.baseline_path) {
    const { data } = await client.storage.from("baselines").download(camera.baseline_path);
    if (data) {
      const baselineBytes = new Uint8Array(await data.arrayBuffer());
      let binary = "";
      for (const b of baselineBytes) binary += String.fromCharCode(b);
      baseline = `data:${data.type};base64,${btoa(binary)}`;
    }
  }

  let result: Awaited<ReturnType<typeof lovableVision.analyze>>;
  try {
    result = await lovableVision.analyze(compilePrompt(detections, camera.zone_notes), frame, baseline);
  } catch (error) {
    await logCheck(supabaseAdmin, camera, {
      model: "openai/gpt-6-astra",
      latency_ms: Date.now() - start,
      cost_estimate: null,
      disposition: "model_error",
      raw_json: { error: "Vision analysis failed" },
    });
    await recordUsage(supabaseAdmin, camera.id, {
      failed: 1,
      first: firstLookCost ? 1 : 0,
      cost: firstLookCost,
    });
    throw error;
  }
  const detection = detections.find((d) => d.id === result.verdict.matched_detection);
  if (result.verdict.incident_detected && !detection) throw new Error("AI returned an unknown detection");
  const { data: previous } = await client
    .from("frame_checks")
    .select("raw_json,checked_at")
    .eq("camera_id", cameraId)
    .order("checked_at", { ascending: false })
    .limit(2);
  const history = (previous ?? []).flatMap((p) => {
    const parsed = verdictSchema.safeParse(p.raw_json);
    return parsed.success ? [{ verdict: parsed.data, at: new Date(p.checked_at).getTime() }] : [];
  });
  let state = detection ? disposition(result.verdict, detection, history, Date.now()) : "clear";
  if (face && detection?.primitive === FACE_RULE_PRIMITIVE) {
    result.verdict.summary = `${result.verdict.summary} ${face.note}`.trim();
    result.verdict.reasoning = `${result.verdict.reasoning}\n${face.note}`;
  }
  const faceJson = face ? { face_check: options.faces ?? null } : {};
  await logCheck(supabaseAdmin, camera, {
    model: result.model,
    latency_ms: Date.now() - start,
    cost_estimate: (result.cost ?? FULL_CHECK_COST) + firstLookCost,
    raw_json: { ...result.verdict, ...faceJson },
    disposition: state,
  });
  await recordUsage(supabaseAdmin, camera.id, {
    full: 1,
    first: firstLookCost ? 1 : 0,
    cost: (result.cost ?? FULL_CHECK_COST) + firstLookCost,
  });

  let incidentId: string | null = null;
  let emailError: string | null = null;
  if (state === "alert" && detection) {
    const { data: recent } = await supabaseAdmin
      .from("incidents")
      .select("id")
      .eq("camera_id", camera.id)
      .eq("detection_id", detection.id)
      .gte("detected_at", new Date(Date.now() - 60000).toISOString())
      .order("detected_at", { ascending: false })
      .limit(1);
    if (recent?.length) {
      state = "duplicate";
    } else {
      const { data: priority } = await client
        .from("priority_profiles")
        .select("goals")
        .eq("organization_id", camera.organization_id)
        .single();
      const goals = priority?.goals;
      const weight =
        goals && typeof goals === "object" && !Array.isArray(goals)
          ? Number(goals[detection.goal] ?? 1)
          : 1;
      const score = riskScore(detection.impact, result.verdict.confidence, weight);
      const severity = score >= 20 ? "critical" : score >= 12 ? "high" : score >= 6 ? "medium" : "low";
      const snapshotPath = `${camera.organization_id}/${camera.site_id}/${camera.id}/${crypto.randomUUID()}.jpg`;
      const incidentUpload = await supabaseAdmin.storage
        .from("incident-snapshots")
        .upload(snapshotPath, bytes, { contentType: "image/jpeg" });
      if (incidentUpload.error) throw new Error(incidentUpload.error.message);
      const { data: incident, error: incidentError } = await supabaseAdmin
        .from("incidents")
        .insert({
          organization_id: camera.organization_id,
          site_id: camera.site_id,
          camera_id: camera.id,
          detection_id: detection.id,
          severity,
          confidence: result.verdict.confidence,
          people_count: result.verdict.people_count,
          reasoning: result.verdict.reasoning,
          summary: result.verdict.summary,
          recommended_action: result.verdict.recommended_action,
          snapshot_path: snapshotPath,
          raw_json: { ...result.verdict, ...faceJson },
          risk_score: score,
        })
        .select("id")
        .single();
      if (incidentError) throw new Error(incidentError.message);
      incidentId = incident?.id ?? null;
      await supabaseAdmin.from("audit_log").insert({
        organization_id: camera.organization_id,
        user_id: userId,
        entity_id: incidentId,
        action: "incident_detected",
      });
      const { data: policies } = await supabaseAdmin
        .from("alert_policies")
        .select("*")
        .eq("organization_id", camera.organization_id)
        .eq("enabled", true)
        .eq("severity", severity)
        .limit(20);
      for (const policy of policies ?? []) {
        if (
          policy.channel !== "email" ||
          !policy.sender ||
          !policy.recipients.length ||
          (policy.site_id && policy.site_id !== camera.site_id)
        )
          continue;
        try {
          const key = process.env["LOVABLE_API_KEY"];
          const resend = process.env["RESEND_API_KEY"];
          if (!key || !resend) throw new Error("Email connection unavailable");
          const response = await fetch("https://connector-gateway.lovable.dev/resend/emails", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${key}`,
              "X-Connection-Api-Key": resend,
            },
            body: JSON.stringify({
              from: policy.sender,
              to: policy.recipients,
              subject: `Quickapp Vision: ${severity} incident`,
              text: `${camera.name}\n${result.verdict.summary}\n${result.verdict.recommended_action}`,
            }),
          });
          if (!response.ok) {
            const body = await response.text();
            console.error("Email provider", response.status, body);
            throw new Error(`Email provider [${response.status}]: ${body}`);
          }
        } catch (e) {
          emailError = e instanceof Error ? e.message : "Email failed";
        }
      }
    }
  }
  return { ...result, disposition: state, incidentId, emailError, latencyMs: Date.now() - start };
}
