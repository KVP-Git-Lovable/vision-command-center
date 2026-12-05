import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createIngestCredential } from "@/lib/vision/functions";
import { cameraBudget } from "@/lib/vision/rules";
import { Plus, Camera, MapPin, Pencil, Trash2, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { PageHeading, CameraImage, useWorkspace } from "@/components/vision/shared";
import { useVisionAuth } from "@/components/vision/auth";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Workspace } from "@/lib/vision/data";
export const Route = createFileRoute("/sites-cameras")({
  head: () => ({
    meta: [
      { title: "Sites & Cameras · Quickapp Vision" },
      {
        name: "description",
        content: "Manage sites, camera sampling budgets, zones and baselines.",
      },
      { property: "og:title", content: "Quickapp Vision Sites & Cameras" },
      { property: "og:description", content: "Private multi-site camera configuration." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Sites,
});
function Sites() {
  const { data } = useWorkspace(),
    auth = useVisionAuth(),
    qc = useQueryClient(),
    [open, setOpen] = useState<"site" | "camera" | null>(null),
    [camera, setCamera] = useState<Workspace["cameras"][number] | null>(null),
    [site, setSite] = useState<Workspace["sites"][number] | null>(null);
  function launch(type: "site" | "camera") {
    if (auth.role !== "admin") {
      auth.requestLogin();
      return;
    }
    setCamera(null);
    setSite(null);
    setOpen(type);
  }
  return (
    <>
      <PageHeading
        title="Sites & Cameras"
        subtitle={`${data?.sites.length ?? 0} sites · ${data?.cameras.length ?? 0} cameras · credentials stay on site`}
      >
        <Button variant="outline" onClick={() => launch("site")}>
          <Plus />
          Add site
        </Button>
        <Button onClick={() => launch("camera")}>
          <Plus />
          Add camera
        </Button>
      </PageHeading>
      {data?.sites.map((s) => (
        <section key={s.id} className="mb-8">
          <div className="mb-4 flex items-center gap-3">
            <Building2 className="size-5 text-primary" />
            <div>
              <h2 className="text-sm">{s.name}</h2>
              <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin className="size-3" />
                {s.address} · {s.timezone}
              </p>
            </div>
            <Button
              className="ml-auto"
              variant="ghost"
              size="icon"
              title={`Edit ${s.name}`}
              onClick={() => {
                if (auth.role !== "admin") {
                  auth.requestLogin();
                  return;
                }
                setSite(s);
                setOpen("site");
              }}
            >
              <Pencil />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title={`Delete ${s.name}`}
              onClick={async () => {
                if (auth.role !== "admin") {
                  auth.requestLogin();
                  return;
                }
                if (!window.confirm(`Delete ${s.name}? Remove its cameras first.`)) return;
                const { error } = await supabase.from("sites").delete().eq("id", s.id);
                if (error)
                  toast.error("This site has cameras or incident history and cannot be deleted.");
                else await qc.invalidateQueries({ queryKey: ["vision", auth.org] });
              }}
            >
              <Trash2 />
            </Button>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.cameras
              .filter((c) => c.site_id === s.id)
              .map((c) => (
                <article key={c.id} className="panel overflow-hidden">
                  <CameraImage path={c.last_snapshot_path} demo={c.demo_image} />
                  <div className="p-5">
                    <div className="flex justify-between">
                      <h3 className="text-sm">{c.name}</h3>
                      <span className="flex items-center gap-2 text-[10px] text-muted-foreground">
                        <span className={`status-dot ${c.status === "online" ? "" : "offline"}`} />
                        {c.status}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {c.zone_notes || "No zone notes"}
                    </p>
                    <div className="mt-4 flex justify-between border-t pt-4 text-xs">
                      <span>Every {c.sampling_interval_sec}s</span>
                      <span className="text-muted-foreground">
                        {c.baseline_path ? "Baseline captured" : "No baseline"}
                      </span>
                    </div>
                    <div className="mt-4 flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (auth.role !== "admin") {
                            auth.requestLogin();
                            return;
                          }
                          setCamera(c);
                          setOpen("camera");
                        }}
                      >
                        <Pencil />
                        Configure
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        title={`Delete ${c.name}`}
                        onClick={async () => {
                          if (auth.role !== "admin") {
                            auth.requestLogin();
                            return;
                          }
                          if (!window.confirm(`Delete ${c.name}?`)) return;
                          const { error } = await supabase.from("cameras").delete().eq("id", c.id);
                          if (error)
                            toast.error(
                              "Camera has incident history and cannot be deleted. Set it offline instead.",
                            );
                          else await qc.invalidateQueries({ queryKey: ["vision", auth.org] });
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                </article>
              ))}
          </div>
        </section>
      ))}
      <SetupEditor
        key={`${open}-${camera?.id}-${site?.id}`}
        type={open}
        camera={camera}
        site={site}
        onClose={() => setOpen(null)}
      />
    </>
  );
}
function SetupEditor({
  type,
  camera,
  site,
  onClose,
}: {
  type: "site" | "camera" | null;
  camera: Workspace["cameras"][number] | null;
  site: Workspace["sites"][number] | null;
  onClose: () => void;
}) {
  const { data } = useWorkspace(),
    auth = useVisionAuth(),
    qc = useQueryClient(),
    [name, setName] = useState(camera?.name ?? site?.name ?? ""),
    [address, setAddress] = useState(site?.address ?? ""),
    [siteId, setSiteId] = useState(camera?.site_id ?? data?.sites[0]?.id ?? ""),
    [interval, setIntervalValue] = useState(camera?.sampling_interval_sec ?? 30),
    [source, setSource] = useState(camera?.source_type ?? "video_upload"),
    [zone, setZone] = useState(camera?.zone_notes ?? ""),
    [status, setStatus] = useState(camera?.status ?? "offline"),
    [brand, setBrand] = useState(camera?.brand ?? "Generic"),
    [busy, setBusy] = useState(false),
    [cost, setCost] = useState<number | null>(null),
    [ingestSecret, setIngestSecret] = useState(""),
    createCredential = useServerFn(createIngestCredential);
  const checks = Math.round((30 * 24 * 3600) / interval);
  useEffect(() => {
    if (!camera) return;
    void supabase
      .from("frame_checks")
      .select("cost_estimate")
      .eq("camera_id", camera.id)
      .order("checked_at", { ascending: false })
      .limit(20)
      .then(({ data: rows }) => {
        const values = (rows ?? []).flatMap((r) =>
          r.cost_estimate === null ? [] : [r.cost_estimate],
        );
        setCost(values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
      });
  }, [camera?.id]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    let error;
    if (type === "site") {
      const values = { organization_id: auth.org, name, address };
      const r = site
        ? await supabase.from("sites").update(values).eq("id", site.id)
        : await supabase.from("sites").insert(values);
      error = r.error;
    } else {
      const values = {
        organization_id: auth.org,
        name,
        site_id: siteId,
        sampling_interval_sec: interval,
        source_type: source,
        zone_notes: zone,
        status,
        brand,
      };
      const r = camera
        ? await supabase.from("cameras").update(values).eq("id", camera.id)
        : await supabase.from("cameras").insert(values);
      error = r.error;
    }
    setBusy(false);
    if (error) toast.error(error.message);
    else {
      toast.success(`${type === "site" ? "Site" : "Camera"} saved`);
      await qc.invalidateQueries({ queryKey: ["vision", auth.org] });
      onClose();
    }
  }
  return (
    <Sheet open={!!type} onOpenChange={onClose}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetTitle>
          {camera || site ? "Edit" : "Add"} {type}
        </SheetTitle>
        <SheetDescription>
          {type === "camera"
            ? "Metadata only · no credentials or LAN URLs"
            : "Site details and camera organization"}
        </SheetDescription>
        <form className="vision-form mt-7" onSubmit={save}>
          <label>
            Name
            <input required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          {type === "site" ? (
            <label>
              Address
              <textarea value={address} onChange={(e) => setAddress(e.target.value)} />
            </label>
          ) : (
            <>
              <label>
                Site
                <select required value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                  {data?.sites.map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Source
                <select value={source} onChange={(e) => setSource(e.target.value)}>
                  <option value="video_upload">Uploaded video / image</option>
                  <option value="webcam_sim">Browser webcam</option>
                </select>
              </label>
              <label>
                Brand
                <input value={brand} onChange={(e) => setBrand(e.target.value)} />
              </label>
              <label>
                Zone notes
                <textarea value={zone} onChange={(e) => setZone(e.target.value)} />
              </label>
              <label>
                Sampling interval (seconds)
                <input
                  type="number"
                  min={5}
                  required
                  value={interval}
                  onChange={(e) => setIntervalValue(Math.max(5, Number(e.target.value)))}
                />
              </label>
              <div className="border-l-2 border-primary pl-3">
                <p className="text-xs">
                  {checks.toLocaleString()} checks / month at 24-hour sampling
                </p>
                <p className="mt-2 text-[10px] text-muted-foreground">
                  {cost === null
                    ? "Analyze a sample to estimate monthly credits."
                    : `${(checks * cost).toFixed(1)} estimated credits / month from recent checks.`}
                </p>
              </div>
              <label>
                Status
                <select value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="offline">Offline</option>
                  <option value="online">Online</option>
                </select>
              </label>
              <p className="text-xs text-muted-foreground">
                Capture a baseline from the Test Console after adding this camera.
              </p>
              {camera && (
                <div className="border-t pt-4">
                  <h3 className="mb-3 text-sm">External frame ingest</h3>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={async () => {
                      try {
                        const r = await createCredential({
                          data: {
                            organizationId: auth.org,
                            siteId: camera.site_id,
                            cameraId: camera.id,
                          },
                        });
                        setIngestSecret(r.secret);
                        toast.success("New ingest credential created");
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : "Could not create credential");
                      }
                    }}
                  >
                    Generate ingest secret
                  </Button>
                  {ingestSecret && (
                    <>
                      <p className="mt-3 text-xs text-muted-foreground">
                        Shown once. Send as x-ingest-secret to /api/public/ingest.
                      </p>
                      <input
                        className="mt-3 w-full"
                        aria-label="New ingest secret"
                        readOnly
                        value={ingestSecret}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => navigator.clipboard.writeText(ingestSecret)}
                      >
                        Copy secret
                      </Button>
                    </>
                  )}
                </div>
              )}
            </>
          )}
          <Button disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
