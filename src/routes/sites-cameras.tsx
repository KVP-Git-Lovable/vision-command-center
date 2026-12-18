import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Camera,
  MapPin,
  Pencil,
  Trash2,
  Building2,
  Download,
  KeyRound,
  RefreshCw,
  Ban,
  Wifi,
  CircleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { PageHeading, CameraImage, useWorkspace, age } from "@/components/vision/shared";
import { useVisionAuth } from "@/components/vision/auth";
import { AllowedFaces } from "@/components/vision/allowed-faces";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { Workspace } from "@/lib/vision/data";
import {
  listSiteRelays,
  provisionSiteRelay,
  revokeSiteRelay,
} from "@/lib/vision/relay.functions";

export const Route = createFileRoute("/sites-cameras")({
  head: () => ({
    meta: [
      { title: "Sites & Cameras · Quickapp Vision" },
      { name: "description", content: "Connect real CCTV cameras and manage sites, zones and monitoring hours." },
      { property: "og:title", content: "Quickapp Vision Sites & Cameras" },
      { property: "og:description", content: "Private multi-site camera configuration and on-site relay setup." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Sites,
});

type Relay = {
  id: string;
  site_id: string;
  name: string;
  key_scope: string;
  last_seen_at: string | null;
  last_rejection_reason: string | null;
  revoked: boolean;
};
type RelayResult = {
  secret: string;
  gatewayId: string;
  cameras: {
    id: string;
    name: string;
    sampling_interval_sec: number;
    monitoring_start: string;
    monitoring_end: string;
    daily_check_limit: number;
  }[];
};

const pilotCameraNames = `Assembly Line 1
Robot Cell A
Press Shop
Weld Shop
Paint Shop
Battery Assembly
Forklift Lane A
Dispatch Dock
Emergency Exit A
Emergency Exit B`;

function downloadJson(filename: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function relayState(relay?: Relay) {
  if (!relay || relay.revoked) return { label: "Not connected", className: "offline" };
  if (!relay.last_seen_at) return { label: "Waiting for relay", className: "offline" };
  const minutes = (Date.now() - new Date(relay.last_seen_at).getTime()) / 60000;
  if (minutes <= 2) return { label: "Relay online", className: "" };
  if (minutes <= 10) return { label: "Relay delayed", className: "delayed" };
  return { label: "Relay offline", className: "offline" };
}

function Sites() {
  const { data } = useWorkspace();
  const auth = useVisionAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState<"site" | "camera" | "connect" | null>(null);
  const [camera, setCamera] = useState<Workspace["cameras"][number] | null>(null);
  const [site, setSite] = useState<Workspace["sites"][number] | null>(null);
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [provisioning, setProvisioning] = useState("");
  const listRelays = useServerFn(listSiteRelays);
  const provision = useServerFn(provisionSiteRelay);
  const revoke = useServerFn(revokeSiteRelay);
  const relaysQuery = useQuery({
    queryKey: ["vision-relays", auth.org],
    queryFn: () => listRelays({ data: { organizationId: auth.org } }),
    enabled: auth.role === "admin",
    refetchInterval: 30000,
  });
  const relays = (relaysQuery.data ?? []) as Relay[];

  function requireAdmin(action: () => void) {
    if (auth.role !== "admin") {
      toast.error("Only admins can change sites and cameras");
      return;
    }
    action();
  }
  function launch(type: "site" | "camera" | "connect") {
    requireAdmin(() => {
      setCamera(null);
      setSite(null);
      setOpen(type);
    });
  }
  async function createKey(siteId: string) {
    setProvisioning(siteId);
    try {
      const result = (await provision({
        data: { organizationId: auth.org, siteId, cameraNames: [] },
      })) as RelayResult;
      setSecrets((current) => ({ ...current, [siteId]: result.secret }));
      await relaysQuery.refetch();
      toast.success("Site relay key is ready. Download its settings now.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create relay key");
    } finally {
      setProvisioning("");
    }
  }
  function downloadSettings(siteId: string) {
    const secret = secrets[siteId];
    const siteData = data?.sites.find((s) => s.id === siteId);
    if (!secret || !siteData) {
      toast.error("Rotate the site key to receive a new downloadable settings file");
      return;
    }
    downloadJson(`vision-relay-${siteData.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`, {
      endpoint: window.location.origin,
      secret,
      timezone: siteData.timezone,
      heartbeatSec: 60,
      configRefreshSec: 60,
      dryRun: false,
      cameras: (data?.cameras ?? [])
        .filter((c) => c.site_id === siteId)
        .map((c) => ({ id: c.id, name: c.name, source: "" })),
    });
  }

  return (
    <>
      <PageHeading
        title="Sites & Cameras"
        subtitle={`${data?.sites.length ?? 0} sites · ${data?.cameras.length ?? 0} cameras · camera passwords stay at the plant`}
      >
        <Button variant="outline" onClick={() => launch("site")}>
          <Plus /> Add site
        </Button>
        <Button variant="outline" onClick={() => launch("camera")}>
          <Plus /> Add camera
        </Button>
        <Button onClick={() => launch("connect")}>
          <Wifi /> Connect 10 cameras
        </Button>
      </PageHeading>

      {!data?.sites.length && (
        <section className="panel p-10 text-center">
          <Building2 className="mx-auto size-8 text-accent-gold" />
          <h2 className="mt-4 text-sm">Start with your first plant</h2>
          <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-muted-foreground">
            Add a site, connect its cameras, then assign the four shadow-mode Automotive detections.
          </p>
          <Button className="mt-5" onClick={() => launch("site")}><Plus /> Add site</Button>
        </section>
      )}

      {data?.sites.map((s) => {
        const relay = relays.find((r) => r.site_id === s.id && !r.revoked);
        const state = relayState(relay);
        const siteCameras = data.cameras.filter((c) => c.site_id === s.id);
        return (
          <section key={s.id} className="mb-8">
            <div className="mb-4 flex items-center gap-3">
              <Building2 className="size-5 text-primary" />
              <div>
                <h2 className="text-sm">{s.name}</h2>
                <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="size-3" /> {s.address} · {s.timezone}
                </p>
              </div>
              <Button className="ml-auto" variant="ghost" size="icon" title={`Edit ${s.name}`}
                onClick={() => requireAdmin(() => { setSite(s); setCamera(null); setOpen("site"); })}>
                <Pencil />
              </Button>
              <Button variant="ghost" size="icon" title={`Delete ${s.name}`}
                onClick={() => requireAdmin(async () => {
                  if (!window.confirm(`Delete ${s.name}? Remove its cameras first.`)) return;
                  const { error } = await supabase.from("sites").delete().eq("id", s.id);
                  if (error) toast.error("This site has cameras or incident history and cannot be deleted.");
                  else await qc.invalidateQueries({ queryKey: ["vision", auth.org] });
                })}>
                <Trash2 />
              </Button>
            </div>

            <div className="panel mb-4 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex size-9 items-center justify-center rounded bg-primary/10 text-primary"><Wifi className="size-5" /></div>
                <div className="min-w-40 flex-1">
                  <h3 className="flex items-center gap-2 text-sm">Vision Relay <span className={`status-dot ${state.className}`} /></h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {state.label}{relay?.last_seen_at ? ` · last contact ${age(relay.last_seen_at)}` : " · one key covers every camera at this site"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" asChild><a href="/relay/vision-relay.mjs" download><Download /> Download relay</a></Button>
                  <Button size="sm" variant="outline" asChild><a href="/relay/start-relay.cmd" download><Download /> Windows starter</a></Button>
                  <Button size="sm" variant="outline" asChild title="Only for cameras with an Unknown person (face check) rule; keep both files next to the relay"><a href="/relay/face-check.mjs" download><Download /> Face check files</a></Button>
                  <Button size="sm" variant="ghost" asChild><a href="/relay/package.json" download>package.json</a></Button>
                  <Button size="sm" variant="outline" disabled={!secrets[s.id]} onClick={() => downloadSettings(s.id)}><Download /> Settings</Button>
                  <Button size="sm" variant="outline" disabled={provisioning === s.id} onClick={() => requireAdmin(() => void createKey(s.id))}>
                    {relay ? <RefreshCw /> : <KeyRound />} {provisioning === s.id ? "Preparing…" : relay ? "Rotate key" : "Create site key"}
                  </Button>
                  {relay && <Button size="sm" variant="ghost" onClick={() => requireAdmin(async () => {
                    if (!window.confirm("Revoke this relay key? The on-site relay will stop until a new key is installed.")) return;
                    const result = await revoke({ data: { organizationId: auth.org, gatewayId: relay.id } });
                    if (result.revoked) {
                      setSecrets((current) => { const next = { ...current }; delete next[s.id]; return next; });
                      await relaysQuery.refetch();
                      toast.success("Relay key revoked");
                    }
                  })}><Ban /> Revoke</Button>}
                </div>
              </div>
              {secrets[s.id] && (
                <div className="mt-4 rounded border border-warning/40 bg-warning/10 p-3">
                  <p className="text-xs">New site key — shown once. Download settings or copy it to the factory computer now.</p>
                  <div className="mt-2 flex gap-2"><input aria-label={`Relay secret for ${s.name}`} readOnly value={secrets[s.id]} className="min-w-0 flex-1" /><Button size="sm" variant="ghost" onClick={() => navigator.clipboard.writeText(secrets[s.id] ?? "")}>Copy</Button></div>
                </div>
              )}
              {relay?.last_rejection_reason && <p className="mt-3 flex items-center gap-2 text-xs text-destructive"><CircleAlert className="size-4" /> Last rejected frame: {relay.last_rejection_reason}</p>}
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {siteCameras.map((c) => (
                <article key={c.id} className="panel overflow-hidden">
                  <CameraImage path={c.last_snapshot_path} />
                  <div className="p-5">
                    <div className="flex justify-between gap-3">
                      <h3 className="text-sm">{c.name}</h3>
                      <span className="flex shrink-0 items-center gap-2 text-[10px] capitalize text-muted-foreground"><span className={`status-dot ${c.status === "online" ? "" : c.status}`} />{c.status}</span>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">{c.zone_notes || "No zone notes"}</p>
                    <p className="mt-2 text-[10px] text-muted-foreground">{c.last_frame_at ? `Last frame ${age(c.last_frame_at)}` : "No frame received"}</p>
                    <div className="mt-4 flex justify-between border-t pt-4 text-xs"><span>Every {c.sampling_interval_sec}s</span><span className="text-muted-foreground">{c.monitoring_start}–{c.monitoring_end}</span></div>
                    <div className="mt-4 flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => requireAdmin(() => { setCamera(c); setSite(null); setOpen("camera"); })}><Pencil /> Configure</Button>
                      <Button size="icon" variant="ghost" title={`Delete ${c.name}`} onClick={() => requireAdmin(async () => {
                        if (!window.confirm(`Delete ${c.name}?`)) return;
                        const { error } = await supabase.from("cameras").delete().eq("id", c.id);
                        if (error) toast.error("Camera has incident history and cannot be deleted. Set it offline instead.");
                        else await qc.invalidateQueries({ queryKey: ["vision", auth.org] });
                      })}><Trash2 /></Button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      })}
      <SetupEditor key={`${open}-${camera?.id}-${site?.id}`} type={open === "connect" ? null : open} camera={camera} site={site} onClose={() => setOpen(null)} />
      <ConnectCameras open={open === "connect"} onClose={() => setOpen(null)} onSecret={(siteId, secret) => setSecrets((current) => ({ ...current, [siteId]: secret }))} onSaved={async () => { await qc.invalidateQueries({ queryKey: ["vision", auth.org] }); await relaysQuery.refetch(); }} />
    </>
  );
}

function ConnectCameras({ open, onClose, onSecret, onSaved }: { open: boolean; onClose: () => void; onSecret: (siteId: string, secret: string) => void; onSaved: () => Promise<void> }) {
  const { data } = useWorkspace();
  const auth = useVisionAuth();
  const provision = useServerFn(provisionSiteRelay);
  const [siteId, setSiteId] = useState("");
  const [names, setNames] = useState(pilotCameraNames);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ siteId: string; value: RelayResult } | null>(null);
  const selectedSite = data?.sites.find((s) => s.id === siteId);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const cameraNames = names.split("\n").map((n) => n.trim()).filter(Boolean);
    if (!siteId) { toast.error("Add and select a site first"); return; }
    if (cameraNames.length < 1 || cameraNames.length > 10) { toast.error("Enter between 1 and 10 camera names"); return; }
    setBusy(true);
    try {
      const value = (await provision({ data: { organizationId: auth.org, siteId, cameraNames } })) as RelayResult;
      setResult({ siteId, value });
      onSecret(siteId, value.secret);
      await onSaved();
      toast.success(`${cameraNames.length} cameras and one site key created`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Camera setup failed");
    } finally { setBusy(false); }
  }
  function downloadResult() {
    if (!result || !selectedSite) return;
    downloadJson("vision-relay.json", {
      endpoint: window.location.origin,
      secret: result.value.secret,
      timezone: selectedSite.timezone,
      heartbeatSec: 60,
      configRefreshSec: 60,
      dryRun: false,
      cameras: result.value.cameras.map((c) => ({ id: c.id, name: c.name, source: "" })),
    });
  }
  return (
    <Sheet open={open} onOpenChange={onClose}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetTitle>Connect plant cameras</SheetTitle>
        <SheetDescription className="mt-2">Create up to ten cameras and one site-wide relay key. No camera address or password enters the cloud.</SheetDescription>
        <ol className="mt-6 grid gap-3 text-xs leading-5 text-muted-foreground">
          <li><span className="font-semibold text-foreground">1.</span> Create the camera records below.</li>
          <li><span className="font-semibold text-foreground">2.</span> Download the relay and settings onto one always-on plant computer.</li>
          <li><span className="font-semibold text-foreground">3.</span> On that computer only, fill each source with its local camera or recorder address, then run the relay.</li>
        </ol>
        <form className="vision-form mt-6" onSubmit={submit}>
          <label>Plant site<select required value={siteId} onChange={(e) => { setSiteId(e.target.value); setResult(null); }}><option value="">Select a site</option>{data?.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>Camera names — one per line<textarea rows={11} required value={names} onChange={(e) => setNames(e.target.value)} /></label>
          <Button disabled={busy || !!result}>{busy ? "Creating cameras…" : result ? "Cameras created" : "Create cameras & site key"}</Button>
        </form>
        {result && (
          <div className="mt-6 rounded border border-success/40 bg-success/10 p-4">
            <h3 className="text-sm">Connection kit ready</h3>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">The key is shown only this once. Keep the settings file on the plant computer and do not upload it back here.</p>
            <input className="mt-3 w-full" readOnly aria-label="New site relay secret" value={result.value.secret} />
            <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" onClick={downloadResult}><Download /> Download settings</Button><Button size="sm" variant="outline" asChild><a href="/relay/vision-relay.mjs" download><Download /> Download relay</a></Button><Button size="sm" variant="ghost" onClick={() => navigator.clipboard.writeText(result.value.secret)}>Copy key</Button></div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function SetupEditor({ type, camera, site, onClose }: { type: "site" | "camera" | null; camera: Workspace["cameras"][number] | null; site: Workspace["sites"][number] | null; onClose: () => void }) {
  const { data } = useWorkspace();
  const auth = useVisionAuth();
  const qc = useQueryClient();
  const [name, setName] = useState(camera?.name ?? site?.name ?? "");
  const [address, setAddress] = useState(site?.address ?? "");
  const [siteId, setSiteId] = useState(camera?.site_id ?? data?.sites[0]?.id ?? "");
  const [interval, setIntervalValue] = useState(camera?.sampling_interval_sec ?? 5);
  const [source, setSource] = useState(camera?.source_type ?? "rtsp_agent");
  const [zone, setZone] = useState(camera?.zone_notes ?? "");
  const [status, setStatus] = useState(camera?.status ?? "offline");
  const [brand, setBrand] = useState(camera?.brand ?? "Generic");
  const [monitoringStart, setMonitoringStart] = useState(camera?.monitoring_start ?? "00:00");
  const [monitoringEnd, setMonitoringEnd] = useState(camera?.monitoring_end ?? "23:59");
  const [dailyLimit, setDailyLimit] = useState(camera?.daily_check_limit ?? 17280);
  const [busy, setBusy] = useState(false);
  const [cost, setCost] = useState<number | null>(null);
  const checks = Math.round((30 * 24 * 3600) / interval);
  useEffect(() => {
    if (!camera) return;
    void supabase.from("frame_checks").select("cost_estimate").eq("camera_id", camera.id).order("checked_at", { ascending: false }).limit(20).then(({ data: rows }) => {
      const values = (rows ?? []).flatMap((r) => r.cost_estimate === null ? [] : [r.cost_estimate]);
      setCost(values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
    });
  }, [camera]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    let error;
    if (type === "site") {
      const values = { organization_id: auth.org, name, address };
      const r = site ? await supabase.from("sites").update(values).eq("id", site.id) : await supabase.from("sites").insert(values);
      error = r.error;
    } else {
      const values = { organization_id: auth.org, name, site_id: siteId, sampling_interval_sec: interval, source_type: source, zone_notes: zone, status, brand, monitoring_start: monitoringStart, monitoring_end: monitoringEnd, daily_check_limit: dailyLimit };
      const r = camera ? await supabase.from("cameras").update(values).eq("id", camera.id) : await supabase.from("cameras").insert(values);
      error = r.error;
    }
    setBusy(false);
    if (error) toast.error(error.message);
    else { toast.success(`${type === "site" ? "Site" : "Camera"} saved`); await qc.invalidateQueries({ queryKey: ["vision", auth.org] }); onClose(); }
  }
  return (
    <Sheet open={!!type} onOpenChange={onClose}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetTitle>{camera || site ? "Edit" : "Add"} {type}</SheetTitle>
        <SheetDescription>{type === "camera" ? "Metadata only · stream addresses and passwords stay in the on-site relay file" : "Site details and camera organization"}</SheetDescription>
        <form className="vision-form mt-7" onSubmit={save}>
          <label>Name<input required value={name} onChange={(e) => setName(e.target.value)} /></label>
          {type === "site" ? <label>Address<textarea value={address} onChange={(e) => setAddress(e.target.value)} /></label> : <>
            <label>Site<select required value={siteId} onChange={(e) => setSiteId(e.target.value)}>{data?.sites.map((s) => <option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
            <label>Source<select value={source} onChange={(e) => setSource(e.target.value)}><option value="rtsp_agent">On-site Vision Relay</option><option value="video_upload">Uploaded video / image</option><option value="webcam_sim">Browser webcam</option></select></label>
            <label>Brand<input value={brand} onChange={(e) => setBrand(e.target.value)} /></label>
            <label>Zone notes<textarea value={zone} onChange={(e) => setZone(e.target.value)} /></label>
            <div className="grid grid-cols-2 gap-3"><label>Monitoring starts<input type="time" required value={monitoringStart} onChange={(e) => setMonitoringStart(e.target.value)} /></label><label>Monitoring ends<input type="time" required value={monitoringEnd} onChange={(e) => setMonitoringEnd(e.target.value)} /></label></div>
            <label>Sampling interval (seconds)<input type="number" min={5} required value={interval} onChange={(e) => setIntervalValue(Math.max(5, Number(e.target.value)))} /></label>
            <label>Daily AI check limit<input type="number" min={1} required value={dailyLimit} onChange={(e) => setDailyLimit(Math.max(1, Number(e.target.value)))} /></label>
            <div className="border-l-2 border-primary pl-3"><p className="text-xs">{checks.toLocaleString()} possible checks / month at 24-hour sampling</p><p className="mt-2 text-[10px] text-muted-foreground">{cost === null ? "Analyze a sample to estimate monthly cost." : `$${(checks * cost).toFixed(2)} estimated / month from recent checks.`}</p></div>
            <label>Status<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="offline">Offline</option><option value="delayed">Delayed</option><option value="online">Online</option></select></label>
            {camera && <AllowedFaces cameraId={camera.id} />}
            <p className="text-xs text-muted-foreground">Capture a baseline from the Test Console after adding this camera.</p>
          </>}
          <Button disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
