import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Check, ArrowUpRight, X, Clock, Shield, Users } from "lucide-react";
import { CameraImage, Severity, useWorkspace, age } from "./shared";
import { useVisionAuth } from "./auth";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { canReview } from "@/lib/vision/roles";
import type { Workspace } from "@/lib/vision/data";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { viewAllowedFaces } from "@/lib/vision/faces.functions";
import { FACE_LOG_PRIMITIVE, FACE_RULE_PRIMITIVE } from "@/lib/vision/faces";

/** For face-check incidents: the photo(s) of the people allowed at this camera. */
function AllowedFacesReference({ cameraId }: { cameraId: string }) {
  const view = useServerFn(viewAllowedFaces);
  const faces = useQuery({
    queryKey: ["allowed-faces-view", cameraId],
    queryFn: () => view({ data: { cameraId } }),
  });
  const list = faces.data ?? [];
  const first = list[0];
  return (
    <div>
      {first?.url ? (
        <div className={list.length > 1 ? "grid grid-cols-2 gap-1" : ""}>
          {list
            .slice(0, 4)
            .map((f) =>
              f.url ? (
                <img
                  key={f.file}
                  src={f.url}
                  alt={f.name}
                  className="aspect-video w-full rounded object-cover"
                />
              ) : null,
            )}
        </div>
      ) : (
        <div className="flex aspect-video items-center justify-center rounded bg-muted text-xs text-muted-foreground">
          {faces.isLoading ? "Loading…" : "No allowed-person photo"}
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        Allowed {list.length === 1 ? "person" : "people"}
        {list.length ? `: ${list.map((f) => f.name).join(", ")}` : ""}
      </p>
    </div>
  );
}

/** For arrived/left incidents: the saved photos of the person who was matched. */
function MatchedPersonReference({ cameraId, person }: { cameraId: string; person: string | null }) {
  const view = useServerFn(viewAllowedFaces);
  const faces = useQuery({
    queryKey: ["allowed-faces-view", cameraId],
    queryFn: () => view({ data: { cameraId } }),
  });
  const list = (faces.data ?? []).filter((f) => f.url && f.name === person);
  return (
    <div>
      {list.length ? (
        <div className={list.length > 1 ? "grid grid-cols-2 gap-1" : ""}>
          {list.slice(0, 4).map((f) => (
            <img
              key={f.file}
              src={f.url!}
              alt={f.name}
              className="aspect-video w-full rounded object-cover"
            />
          ))}
        </div>
      ) : (
        <div className="flex aspect-video items-center justify-center rounded bg-muted text-xs text-muted-foreground">
          {faces.isLoading ? "Loading…" : "No saved photo of this person"}
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        Saved photo{list.length === 1 ? "" : "s"} of {person ?? "the matched person"}: compare the
        face with the snapshot
      </p>
    </div>
  );
}

export type Incident = Workspace["incidents"][number];
export function IncidentDrawer({
  incident,
  onClose,
}: {
  incident: Incident | null;
  onClose: () => void;
}) {
  const { data } = useWorkspace(),
    auth = useVisionAuth(),
    qc = useQueryClient(),
    [notes, setNotes] = useState(""),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [reviews, setReviews] = useState<{ action: string; notes: string; created_at: string }[]>([]);
  const camera = data?.cameras.find((c) => c.id === incident?.camera_id),
    site = data?.sites.find((s) => s.id === incident?.site_id),
    detection = data?.detections.find((d) => d.id === incident?.detection_id);
  useEffect(() => {
    setNotes("");
    setReason("");
    setReviews([]);
    if (incident && auth.user)
      void supabase
        .from("incident_reviews")
        .select("action,notes,created_at")
        .eq("incident_id", incident.id)
        .order("created_at", { ascending: false })
        .limit(30)
        .then(({ data }) => setReviews(data ?? []));
  }, [incident?.id]);
  async function review(action: string) {
    if (!auth.user || !auth.org) {
      auth.requestLogin();
      return;
    }
    if (!canReview(auth.role)) {
      toast.error("Viewers can't review incidents. Ask an admin.");
      return;
    }
    if (!incident) return;
    if (action === "false_positive" && !reason) {
      toast.error("Choose a false-positive reason first");
      return;
    }
    setBusy(true);
    const { error } = await supabase.rpc("vision_review_incident", {
      _incident: incident.id,
      _action: action,
      _reason: reason,
      _notes: notes,
    });
    setBusy(false);
    if (error) toast.error(error.message);
    else {
      toast.success(`Incident ${action.replace("_", " ")}`);
      await qc.invalidateQueries({ queryKey: ["vision", auth.org] });
      onClose();
    }
  }
  return (
    <Sheet
      open={!!incident}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent className="max-w-6xl">
        {incident && (
          <>
            <SheetTitle className="text-2xl leading-snug">{incident.summary}</SheetTitle>
            <SheetDescription className="mt-3">
              {camera?.name} · {site?.name} · {age(incident.detected_at)}
            </SheetDescription>
            <div className="my-5 flex gap-2">
              <Severity value={incident.severity} />
              <Severity value={incident.status} />
            </div>
            <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <CameraImage path={incident.snapshot_path} />
                    <p className="mt-2 text-xs text-muted-foreground">Incident snapshot</p>
                  </div>
                  {detection?.primitive === FACE_RULE_PRIMITIVE && camera ? (
                    <AllowedFacesReference cameraId={camera.id} />
                  ) : detection?.primitive === FACE_LOG_PRIMITIVE && camera ? (
                    <MatchedPersonReference
                      cameraId={camera.id}
                      person={facePerson(incident.raw_json)}
                    />
                  ) : (
                    <div>
                      <CameraImage path={camera?.baseline_path ?? null} bucket="baselines" />
                      <p className="mt-2 text-xs text-muted-foreground">Baseline reference</p>
                    </div>
                  )}
                </div>
                <div className="my-6 grid grid-cols-3 gap-3 border-y py-4">
                  <div>
                    <p className="section-label">Confidence</p>
                    <p className="mt-2 text-lg">{Math.round(incident.confidence * 100)}%</p>
                  </div>
                  <div>
                    <p className="section-label">People</p>
                    <p className="mt-2 text-lg">{incident.people_count}</p>
                  </div>
                  <div>
                    <p className="section-label">Risk score</p>
                    <p className="mt-2 text-lg">{incident.risk_score}</p>
                  </div>
                </div>
                <h3 className="text-sm">AI reasoning</h3>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">{incident.reasoning}</p>
                <div className="mt-5 border-l-2 border-accent-gold pl-4">
                  <p className="text-xs text-accent-gold">Recommended action</p>
                  <p className="mt-2 text-sm">{incident.recommended_action}</p>
                </div>
                <p className="mt-5 text-xs text-muted-foreground">
                  Detection · {detection?.name ?? "Unassigned"}
                </p>
                <details className="my-6 border-y py-4">
                  <summary className="cursor-pointer text-xs">Analysis JSON</summary>
                  <pre className="mt-3 overflow-x-auto text-[11px]">
                    {JSON.stringify(incident.raw_json, null, 2)}
                  </pre>
                </details>
              </div>
              <div className="lg:sticky lg:top-20 lg:self-start">
                <h3 className="mb-4 text-sm">Review</h3>
                <label>
                  Reviewer notes
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add observations or follow-up…"
                  />
                </label>
                <label className="mt-4">
                  False-positive reason
                  <select value={reason} onChange={(e) => setReason(e.target.value)}>
                    <option value="">Choose a reason</option>
                    <option value="lighting_glare">Lighting / glare</option>
                    <option value="normal_activity">Normal activity</option>
                    <option value="wrong_zone">Wrong zone</option>
                    <option value="misclassified">Misclassified</option>
                  </select>
                </label>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Button disabled={busy} onClick={() => review("verified")}>
                    <Check />
                    Verify
                  </Button>
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() => review("false_positive")}
                  >
                    <X />
                    False positive
                  </Button>
                  <Button disabled={busy} variant="outline" onClick={() => review("escalated")}>
                    <ArrowUpRight />
                    Escalate
                  </Button>
                  <Button disabled={busy} variant="ghost" onClick={() => review("resolved")}>
                    Resolve
                  </Button>
                </div>
                <h3 className="mt-8 text-sm">Audit trail</h3>
                <div className="mt-4 flex gap-3 text-xs text-muted-foreground">
                  <Clock className="size-4" />
                  <span>Detected · {new Date(incident.detected_at).toLocaleString()}</span>
                </div>
                {reviews.map((r, i) => (
                  <div key={i} className="mt-4 border-l pl-4 text-xs">
                    <p>
                      {r.action.replace("_", " ")} · {new Date(r.created_at).toLocaleString()}
                    </p>
                    <p className="mt-1 text-muted-foreground">{r.notes}</p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
export async function quickReview(
  incident: Incident,
  action: string,
  auth: ReturnType<typeof useVisionAuth>,
  invalidate: () => Promise<void>,
) {
  if (!auth.user || !auth.org) {
    auth.requestLogin();
    return;
  }
  if (!canReview(auth.role)) {
    toast.error("Viewers can't review incidents. Ask an admin.");
    return;
  }
  const { error } = await supabase.rpc("vision_review_incident", {
    _incident: incident.id,
    _action: action,
    _reason: "",
    _notes: "",
  });
  if (error) toast.error(error.message);
  else {
    toast.success(`Incident ${action}`);
    await invalidate();
  }
}

/** The person an arrived/left incident was matched to, from its raw_json.face_log. */
function facePerson(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const log = (raw as { face_log?: { person?: unknown } }).face_log;
  return typeof log?.person === "string" ? log.person : null;
}
