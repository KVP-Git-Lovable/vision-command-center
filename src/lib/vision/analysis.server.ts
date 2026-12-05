import type { supabase } from "@/integrations/supabase/client";
import { compilePrompt, disposition, riskScore, scheduleActive, verdictSchema } from "./rules";
import { lovableVision } from "./model.server";
export async function analyzeCamera(
  client: typeof supabase,
  cameraId: string,
  frame: string,
  userId: string | null,
) {
  const { data: camera, error } = await client
    .from("cameras")
    .select("*")
    .eq("id", cameraId)
    .single();
  if (error || !camera) throw new Error("Camera unavailable");
  const { data: links } = await client
    .from("camera_detections")
    .select("detection_id")
    .eq("camera_id", cameraId)
    .limit(100);
  const ids = (links ?? []).map((l) => l.detection_id);
  if (!ids.length) throw new Error("Assign a detection to this camera first");
  const { data: site } = await client
    .from("sites")
    .select("timezone")
    .eq("id", camera.site_id)
    .single();
  const { data: rows } = await client
    .from("detections")
    .select("*")
    .in("id", ids)
    .eq("is_active", true)
    .limit(100);
  const detections = (rows ?? []).filter((d) =>
    scheduleActive(d.schedule, new Date(), site?.timezone ?? "Asia/Kolkata"),
  );
  if (!detections.length) throw new Error("No active detections in this schedule");
  let baseline: string | undefined;
  if (camera.baseline_path) {
    const { data } = await client.storage.from("baselines").download(camera.baseline_path);
    if (data) {
      const bytes = new Uint8Array(await data.arrayBuffer());
      let binary = "";
      for (const b of bytes) binary += String.fromCharCode(b);
      baseline = `data:${data.type};base64,${btoa(binary)}`;
    }
  }
  const start = Date.now();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let result: Awaited<ReturnType<typeof lovableVision.analyze>>;
  try {
    result = await lovableVision.analyze(compilePrompt(detections, camera.zone_notes), frame, baseline);
  } catch (error) {
    await supabaseAdmin.from('frame_checks').insert({ camera_id: camera.id, site_id: camera.site_id, organization_id: camera.organization_id, model: 'openai/gpt-6-astra', latency_ms: Date.now() - start, cost_estimate: null, disposition: 'model_error', raw_json: { error: 'Vision analysis failed' } });
    throw error;
  }
  const detection = detections.find((d) => d.id === result.verdict.matched_detection);
  if (result.verdict.incident_detected && !detection)
    throw new Error("AI returned an unknown detection");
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
  const check = await supabaseAdmin
    .from("frame_checks")
    .insert({
      camera_id: camera.id,
      site_id: camera.site_id,
      organization_id: camera.organization_id,
      model: result.model,
      latency_ms: Date.now() - start,
      cost_estimate: result.cost,
      raw_json: result.verdict,
      disposition: state,
    });
  if (check.error) throw new Error(check.error.message);
  const dataPart = frame.split(",")[1];
  if (!dataPart) throw new Error("Invalid frame");
  const bytes = Uint8Array.from(atob(dataPart), (c) => c.charCodeAt(0));
  const path = `${camera.organization_id}/${camera.site_id}/${camera.id}/${crypto.randomUUID()}.jpg`;
  const uploaded = await supabaseAdmin.storage
    .from("incident-snapshots")
    .upload(path, bytes, { contentType: "image/jpeg" });
  if (uploaded.error) throw new Error(uploaded.error.message);
  await supabaseAdmin
    .from("cameras")
    .update({ last_frame_at: new Date().toISOString(), status: "online", last_snapshot_path: path })
    .eq("id", camera.id);
  let incidentId: string | null = null,
    emailError: string | null = null;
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
      const severity =
        score >= 20 ? "critical" : score >= 12 ? "high" : score >= 6 ? "medium" : "low";
      const { data: incident, error: ie } = await supabaseAdmin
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
          snapshot_path: path,
          raw_json: result.verdict,
          risk_score: score,
        })
        .select("id")
        .single();
      if (ie) throw new Error(ie.message);
      incidentId = incident?.id ?? null;
      await supabaseAdmin
        .from("audit_log")
        .insert({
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
      for (const p of policies ?? []) {
        if (
          p.channel !== "email" ||
          !p.sender ||
          !p.recipients.length ||
          (p.site_id && p.site_id !== camera.site_id)
        )
          continue;
        try {
          const key = process.env["LOVABLE_API_KEY"],
            resend = process.env["RESEND_API_KEY"];
          if (!key || !resend) throw new Error("Email connection unavailable");
          const response = await fetch("https://connector-gateway.lovable.dev/resend/emails", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${key}`,
              "X-Connection-Api-Key": resend,
            },
            body: JSON.stringify({
              from: p.sender,
              to: p.recipients,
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
