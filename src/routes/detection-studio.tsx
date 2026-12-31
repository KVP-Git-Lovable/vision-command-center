import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  Plus,
  Shield,
  Factory,
  CarFront,
  ShoppingBag,
  GraduationCap,
  HeartPulse,
  Truck,
  Sparkles,
  ChevronUp,
  ChevronDown,
  ScanLine,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { PageHeading, useWorkspace } from "@/components/vision/shared";
import { useVisionAuth } from "@/components/vision/auth";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { draftDetection } from "@/lib/vision/functions";
import { applyIndustryPack } from "@/lib/vision/relay.functions";
import { toast } from "sonner";
import type { Detection } from "@/lib/vision/rules";
import { enabledGoals, goalLabel, goalWeight, moveGoal } from "@/lib/vision/goals";
import { enabledSee, seeGroups } from "@/lib/vision/see-options";
import { FACE_LOG_PRIMITIVE, FACE_RULE_PRIMITIVE } from "@/lib/vision/faces";
import { useGoalsUpdate } from "@/components/vision/use-goals";
export const Route = createFileRoute("/detection-studio")({
  head: () => ({
    meta: [
      { title: "Detection Studio · Quickapp Vision" },
      {
        name: "description",
        content:
          "Build customer-defined detections from industry packs, priorities and vision primitives.",
      },
      { property: "og:title", content: "Quickapp Vision Detection Studio" },
      {
        property: "og:description",
        content: "Your industry. Your priorities. Your detection framework.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Studio,
});
function Studio() {
  const { data } = useWorkspace(),
    auth = useVisionAuth(),
    qc = useQueryClient(),
    [industry, setIndustry] = useState("manufacturing"),
    [packSite, setPackSite] = useState(""),
    [applying, setApplying] = useState(false),
    [open, setOpen] = useState(false),
    [editing, setEditing] = useState<Detection | null>(null),
    [template, setTemplate] = useState<{
      name: string;
      primitive: string;
      goal: string;
      impact: number;
    } | null>(null),
    applyPack = useServerFn(applyIndustryPack),
    goals = useGoalsUpdate();
  const canManage = auth.role === "admin" || auth.role === "safety_lead";
  function edit(d: Detection | null) {
    if (!auth.user) {
      auth.requestLogin();
      return;
    }
    if (!canManage) {
      toast.error("Only admins and safety leads can edit detections");
      return;
    }
    setEditing(d);
    setTemplate(null);
    setOpen(true);
  }
  const pack = data?.packs.find((p) => p.id === industry);
  const templates = Array.isArray(pack?.templates) ? pack.templates : [];
  const ranked = enabledGoals(data?.priorities);
  async function move(goal: string, direction: -1 | 1) {
    if (!canManage) {
      toast.error("Your role can't change this. Ask an admin.");
      return;
    }
    await goals.update((saved) => moveGoal(saved, goal, direction));
  }
  return (
    <>
      <PageHeading
        title="Detection Studio"
        subtitle="Your industry. Your priorities. Your detection framework."
      >
        <Button onClick={() => edit(null)}>
          <Plus />
          New detection
        </Button>
      </PageHeading>
      <div className="mb-7 grid gap-7 xl:grid-cols-[1.85fr_1fr]">
        <section>
          <h2 className="mb-4 text-sm">Industry packs</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {data?.packs.map((p) => {
              const Icon =
                (
                  {
                    automotive: CarFront,
                    manufacturing: Factory,
                    retail: ShoppingBag,
                    education: GraduationCap,
                    healthcare: HeartPulse,
                    logistics: Truck,
                  } as Record<string, typeof Factory>
                )[p.id] ?? Factory;
              return (
                <Button
                  key={p.id}
                  variant="outline"
                  className={`h-24 flex-col gap-3 ${industry === p.id ? "border-primary bg-primary/5 text-primary" : ""}`}
                  onClick={() => setIndustry(p.id)}
                >
                  <Icon className="size-5" />
                  <span className="text-xs">{p.name}</span>
                </Button>
              );
            })}
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            {templates.map((t, i) => {
              if (!t || typeof t !== "object" || Array.isArray(t)) return null;
              return (
                <Button
                  key={i}
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (!auth.user) {
                      auth.requestLogin();
                      return;
                    }
                    setEditing(null);
                    setTemplate({
                      name: String(t["name"]),
                      primitive: String(t["primitive"]),
                      goal: String(t["goal"]),
                      impact: Number(t["impact"]),
                    });
                    setOpen(true);
                  }}
                >
                  <Plus />
                  {String(t["name"])}
                </Button>
              );
            })}
          </div>
          {templates.length > 0 && (
            <div className="panel mt-4 flex flex-wrap items-end gap-3 p-4">
              <div className="min-w-52 flex-1">
                <p className="text-xs font-semibold">Apply {pack?.name} pack</p>
                <p className="mt-1 text-[10px] leading-4 text-muted-foreground">Add missing templates in shadow mode and assign the pack to every camera at one site.</p>
              </div>
              <select aria-label="Pack destination site" value={packSite} onChange={(e) => setPackSite(e.target.value)} className="min-w-44">
                <option value="">Choose site</option>
                {data?.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <Button size="sm" disabled={!packSite || applying} onClick={async () => {
                if (!canManage) { toast.error("Your role can't change this. Ask an admin."); return; }
                setApplying(true);
                try {
                  const result = await applyPack({ data: { organizationId: auth.org, siteId: packSite, packId: industry } });
                  toast.success(`${result.detections} detections assigned to ${result.cameras} cameras in shadow mode`);
                  await qc.invalidateQueries({ queryKey: ["vision", auth.org] });
                } catch (error) { toast.error(error instanceof Error ? error.message : "Could not apply pack"); }
                finally { setApplying(false); }
              }}>{applying ? "Applying…" : "Apply pack in shadow mode"}</Button>
            </div>
          )}
          <div className="mt-7 border-t pt-5">
            <h3 className="text-sm">Shared building blocks</h3>
            <div className="mt-4 flex flex-wrap gap-3">
              {(data ? enabledSee(data.priorities, data.primitives) : []).map((p) => (
                <span
                  key={p.id}
                  title={data?.primitives.find((b) => b.id === p.id)?.description}
                  className="flex items-center gap-2 text-xs text-muted-foreground"
                >
                  <ScanLine className="size-3 text-accent-gold" />
                  {p.label}
                </span>
              ))}
            </div>
          </div>
        </section>
        <section className="panel p-5">
          <h2 className="text-sm">Priority profile</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Higher priority increases risk and sampling budget
          </p>
          {ranked.map((g, i) => (
            <div key={g} className="mt-3 flex items-center gap-3 border-b pb-2 last:border-0">
              <span className="w-5 text-xs text-accent-gold">{String(i + 1).padStart(2, "0")}</span>
              <span className="flex-1 text-xs">{goalLabel(g)}</span>
              <span className="text-[10px] text-muted-foreground">×{goalWeight(data?.priorities, g)}</span>
              <Button
                variant="ghost"
                size="icon"
                title={`Raise ${goalLabel(g)} priority`}
                disabled={i === 0 || goals.saving}
                onClick={() => move(g, -1)}
              >
                <ChevronUp />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                title={`Lower ${goalLabel(g)} priority`}
                disabled={i === ranked.length - 1 || goals.saving}
                onClick={() => move(g, 1)}
              >
                <ChevronDown />
              </Button>
            </div>
          ))}
        </section>
      </div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm">
          Your detections{" "}
          <span className="ml-2 text-muted-foreground">{data?.detections.length ?? 0}</span>
        </h2>
        <span className="text-xs text-muted-foreground">Shadow → Calibrate → Live</span>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data?.detections.map((d) => (
          <article key={d.id} className="panel p-5">
            <div className="flex items-start justify-between">
              <div className="flex size-9 items-center justify-center rounded bg-primary/10 text-primary">
                <Shield className="size-5" />
              </div>
              <Switch
                aria-label={`Enable ${d.name}`}
                checked={d.is_active}
                onCheckedChange={async (enabled) => {
                  if (!canManage) {
                    toast.error("Your role can't change this. Ask an admin.");
                    return;
                  }
                  const { error } = await supabase
                    .from("detections")
                    .update({ is_active: enabled })
                    .eq("id", d.id);
                  if (error) toast.error(error.message);
                  else await qc.invalidateQueries({ queryKey: ["vision", auth.org] });
                }}
              />
            </div>
            <button
              onClick={() => edit(d)}
              className="mt-4 text-left text-sm font-semibold hover:underline"
            >
              {d.name}
            </button>
            <p className="mt-2 min-h-10 text-xs leading-5 text-muted-foreground">{d.description}</p>
            <div className="mt-4 flex items-center justify-between border-t pt-4">
              <span
                className={`severity ${d.mode === "live" ? "severity-verified" : "severity-medium"}`}
              >
                {d.mode}
              </span>
              <span className="text-[10px] text-muted-foreground">
                {data.assignments.filter((a) => a.detection_id === d.id).length} cameras ·{" "}
                {Math.round(d.confidence_alert * 100)}% threshold
              </span>
            </div>
            <Button variant="ghost" className="mt-3 w-full" size="sm" onClick={() => edit(d)}>
              Configure detection
            </Button>
          </article>
        ))}
      </div>
      <DetectionEditor
        key={`${editing?.id ?? "new"}-${template?.name ?? ""}-${open}`}
        open={open}
        onClose={() => setOpen(false)}
        detection={editing}
        template={template}
      />
    </>
  );
}
function DetectionEditor({
  open,
  onClose,
  detection,
  template,
}: {
  open: boolean;
  onClose: () => void;
  detection: Detection | null;
  template: { name: string; primitive: string; goal: string; impact: number } | null;
}) {
  const { data } = useWorkspace(),
    auth = useVisionAuth(),
    qc = useQueryClient(),
    draft = useServerFn(draftDetection),
    available = enabledGoals(data?.priorities),
    blocks = data?.primitives ?? [],
    visible = enabledSee(data?.priorities, blocks),
    wanted = detection?.goal ?? template?.goal ?? "safety";
  const [name, setName] = useState(detection?.name ?? template?.name ?? ""),
    [goal, setGoal] = useState(
      // A saved detection keeps its goal even after an admin switches that goal off.
      detection || available.includes(wanted) ? wanted : (available[0] ?? wanted),
    ),
    [primitive, setPrimitive] = useState(
      detection?.primitive ??
        template?.primitive ??
        (visible.find((o) => o.id === "ppe") ?? visible[0])?.id ??
        "ppe",
    ),
    [description, setDescription] = useState(detection?.description ?? ""),
    [zone, setZone] = useState(detection?.zone ?? ""),
    [schedule, setSchedule] = useState(detection?.schedule ?? "Always"),
    [duration, setDuration] = useState(detection?.minimum_duration_sec ?? 0),
    [count, setCount] = useState(detection?.count_threshold ?? 1),
    [impact, setImpact] = useState(detection?.impact ?? template?.impact ?? 4),
    [exclusions, setExclusions] = useState(detection?.exclusions ?? ""),
    [mode, setMode] = useState(detection?.mode ?? "shadow"),
    [threshold, setThreshold] = useState(detection?.confidence_alert ?? 0.8),
    [temporal, setTemporal] = useState(detection?.temporal_confirmation ?? true),
    [cameraIds, setCameraIds] = useState(
      data?.assignments.filter((a) => a.detection_id === detection?.id).map((a) => a.camera_id) ??
        [],
    ),
    [text, setText] = useState(""),
    [busy, setBusy] = useState(false);
  async function generate() {
    setBusy(true);
    const drafted = visible
      .map((o) => o.id)
      .filter((id) => id !== FACE_RULE_PRIMITIVE && id !== FACE_LOG_PRIMITIVE);
    try {
      const d = await draft({
        data: {
          text,
          goals: available,
          // Face rules need photos and relay setup, so the AI never picks them.
          primitives: drafted.length ? drafted : undefined,
        },
      });
      setName(d.name);
      setGoal(d.goal);
      setPrimitive(d.primitive);
      setDescription(d.description);
      setZone(d.zone);
      setDuration(d.minimum_duration_sec);
      setCount(d.count_threshold);
      setImpact(d.impact);
      setExclusions(d.exclusions);
      toast.success("Draft ready. Review and confirm before saving.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "AI draft failed");
    } finally {
      setBusy(false);
    }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!["admin", "safety_lead"].includes(auth.role ?? "")) {
      toast.error("Detection editing requires safety lead access");
      return;
    }
    if (!cameraIds.length) {
      toast.error("Assign at least one camera");
      return;
    }
    if (schedule !== "Always" && !/^\d{2}:\d{2}-\d{2}:\d{2}$/.test(schedule)) {
      toast.error("Use Always or HH:MM-HH:MM");
      return;
    }
    setBusy(true);
    const values = {
      organization_id: auth.org,
      name,
      goal,
      primitive,
      description,
      zone,
      schedule,
      minimum_duration_sec: duration,
      count_threshold: count,
      impact,
      exclusions,
      mode,
      confidence_alert: threshold,
      temporal_confirmation: temporal,
      version: (detection?.version ?? 0) + 1,
    };
    const result = detection
      ? await supabase
          .from("detections")
          .update(values)
          .eq("id", detection.id)
          .select("id")
          .single()
      : await supabase.from("detections").insert(values).select("id").single();
    if (result.error || !result.data) {
      setBusy(false);
      toast.error(result.error?.message ?? "Save failed");
      return;
    }
    const id = result.data.id;
    const removed = await supabase.from("camera_detections").delete().eq("detection_id", id);
    if (removed.error) {
      setBusy(false);
      toast.error(removed.error.message);
      return;
    }
    const linked = await supabase
      .from("camera_detections")
      .insert(
        cameraIds.map((camera_id) => ({ camera_id, detection_id: id, organization_id: auth.org })),
      );
    setBusy(false);
    if (linked.error) toast.error(linked.error.message);
    else {
      toast.success("Detection saved");
      await qc.invalidateQueries({ queryKey: ["vision", auth.org] });
      onClose();
    }
  }
  return (
    <Sheet open={open} onOpenChange={onClose}>
      <SheetContent className="max-w-4xl">
        <SheetTitle>{detection ? "Configure detection" : "New detection"}</SheetTitle>
        <SheetDescription>Structured framework · no raw prompts</SheetDescription>
        <div className="copilot-chrome mt-6 rounded-lg p-4">
          <p className="mb-3 flex items-center gap-2 text-xs">
            <Sparkles className="size-4 text-accent-gold" />
            Describe what matters
          </p>
          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full"
            placeholder="Alert when a worker is missing a hard hat in the loading zone…"
          />
          <Button size="sm" className="mt-3" disabled={busy || text.length < 10} onClick={generate}>
            {busy ? "Drafting…" : "Generate detection draft"}
          </Button>
        </div>
        <form className="vision-form mt-6" onSubmit={save}>
          <label>
            Detection name
            <input required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-4">
            <label>
              Goal
              <select value={goal} onChange={(e) => setGoal(e.target.value)}>
                {!available.includes(goal) && (
                  <option value={goal}>{goalLabel(goal)} (switched off)</option>
                )}
                {available.map((g) => (
                  <option key={g} value={g}>
                    {goalLabel(g)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              What to see
              <select value={primitive} onChange={(e) => setPrimitive(e.target.value)}>
                {!visible.some((o) => o.id === primitive) && (
                  <option value={primitive}>
                    {seeGroups(blocks)
                      .flatMap((g) => g.items)
                      .find((o) => o.id === primitive)?.label ?? primitive}{" "}
                    (switched off)
                  </option>
                )}
                {visible.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Detection context
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label>
            Zone
            <input value={zone} onChange={(e) => setZone(e.target.value)} />
          </label>
          <label>
            Schedule (site time)
            <input
              value={schedule}
              onChange={(e) => setSchedule(e.target.value)}
              placeholder="Always or 08:00-18:00"
            />
          </label>
          <div className="grid grid-cols-3 gap-3">
            <label>
              Duration (sec)
              <input
                type="number"
                min={0}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
              />
            </label>
            <label>
              Count threshold
              <input
                type="number"
                min={1}
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
              />
            </label>
            <label>
              Impact (1–5)
              <input
                type="number"
                min={1}
                max={5}
                value={impact}
                onChange={(e) => setImpact(Number(e.target.value))}
              />
            </label>
          </div>
          <label>
            Ignore / exclusions
            <textarea rows={2} value={exclusions} onChange={(e) => setExclusions(e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-4">
            <label>
              Calibration mode
              <select value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="shadow">Shadow · quietly log</option>
                <option value="live">Live · raise alerts</option>
              </select>
            </label>
            <label>
              Live threshold {Math.round(threshold * 100)}%
              <input
                type="range"
                min={0.8}
                max={1}
                step={0.01}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
              />
            </label>
          </div>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={temporal}
              onChange={(e) => setTemporal(e.target.checked)}
            />
            Confirm in 2 of 3 frames
          </label>
          <fieldset>
            <legend className="mb-3 text-xs">Assigned cameras</legend>
            {data?.cameras.map((c) => (
              <label key={c.id} className="mb-3 flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={cameraIds.includes(c.id)}
                  onChange={(e) =>
                    setCameraIds(
                      e.target.checked
                        ? [...cameraIds, c.id]
                        : cameraIds.filter((id) => id !== c.id),
                    )
                  }
                />
                {c.name}
              </label>
            ))}
          </fieldset>
          <Button disabled={busy}>{busy ? "Saving…" : "Confirm and save detection"}</Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
