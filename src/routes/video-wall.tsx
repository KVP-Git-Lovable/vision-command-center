import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  Grid2X2,
  Square,
  Grid3X3,
  Camera,
  Upload,
  Play,
  Square as Stop,
  ScanLine,
  RefreshCw,
  ImagePlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeading, CameraImage, useWorkspace } from "@/components/vision/shared";
import { useVisionAuth } from "@/components/vision/auth";
import { cameraBudget } from "@/lib/vision/rules";
import { analyzeFrame } from "@/lib/vision/functions";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LivePlayer } from "@/components/vision/live-player";
import { getLiveStreams, getPublicLiveStreams } from "@/lib/vision/stream";
import { toast } from "sonner";
import { canReview } from "@/lib/vision/roles";
export const Route = createFileRoute("/video-wall")({
  head: () => ({
    meta: [
      { title: "Video Wall & Test Console · Quickapp Vision" },
      {
        name: "description",
        content: "Monitor camera snapshots and analyze webcam, image or video samples.",
      },
      { property: "og:title", content: "Quickapp Vision Video Wall" },
      { property: "og:description", content: "Camera wall and real vision analysis console." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: VideoWall,
});
function VideoWall() {
  const { data } = useWorkspace(),
    auth = useVisionAuth(),
    liveStreamsFn = useServerFn(getLiveStreams),
    { data: liveStreams } = useQuery({
      queryKey: ["vision-live-streams", auth.org],
      queryFn: () => liveStreamsFn(),
      enabled: !!auth.user && !!auth.org,
      staleTime: 60_000,
      retry: false,
    }),
    live = new Set(liveStreams?.cameraIds ?? []),
    publicLiveFn = useServerFn(getPublicLiveStreams),
    { data: publicLive } = useQuery({
      queryKey: ["vision-public-live-streams"],
      queryFn: () => publicLiveFn(),
      staleTime: 60_000,
      retry: false,
    }),
    // Cameras open to everyone (LIVE_STREAMS_PUBLIC), minus any already live in the grid below.
    openCameras = (publicLive?.cameras ?? []).filter((c) => !live.has(c.id)),
    liveCount = live.size + openCameras.length,
    [grid, setGrid] = useState(2),
    [cameraId, setCameraId] = useState(""),
    [consoleOpen, setConsoleOpen] = useState(true);
  return (
    <>
      <PageHeading
        title="Video Wall"
        subtitle={
          liveCount
            ? `${liveCount} live stream${liveCount > 1 ? "s" : ""} · other tiles show latest sampled frames`
            : "Latest sampled frames · no live camera relay"
        }
      >
        <div className="flex gap-1 rounded border p-1">
          {[
            [1, Square],
            [2, Grid2X2],
            [3, Grid3X3],
          ].map(([n, Icon]) => {
            const I = Icon as typeof Square;
            return (
              <Button
                key={Number(n)}
                size="icon"
                variant={grid === n ? "secondary" : "ghost"}
                title={`${n} × ${n} grid`}
                onClick={() => setGrid(Number(n))}
              >
                <I />
              </Button>
            );
          })}
        </div>
        <Button variant="outline" onClick={() => setConsoleOpen(!consoleOpen)}>
          <ScanLine />
          Test Console
        </Button>
      </PageHeading>
      {openCameras.length > 0 && (
        <div
          className={`mb-4 grid gap-4 ${grid === 1 ? "grid-cols-1" : grid === 2 ? "md:grid-cols-2" : "md:grid-cols-3"}`}
        >
          {openCameras.map((c) => (
            <article key={c.id} className="panel overflow-hidden">
              <div className="relative">
                <LivePlayer
                  cameraId={c.id}
                  publicAccess
                  fallback={<CameraImage path={null} />}
                />
                <div className="camera-overlay" />
                <div className="absolute left-4 right-4 top-4 flex justify-between">
                  <span className="rounded bg-overlay px-2 py-1 text-[10px] text-chrome-foreground">
                    {c.name}
                  </span>
                </div>
                <div className="absolute bottom-4 left-4 right-4 flex justify-between text-[10px] text-chrome-foreground">
                  <span>Office camera</span>
                  <span>Live view</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <div
        className={`grid gap-4 ${grid === 1 ? "grid-cols-1" : grid === 2 ? "md:grid-cols-2" : "md:grid-cols-3"}`}
      >
        {data?.cameras.slice(0, grid === 1 ? 1 : 12).map((c) => (
          <article key={c.id} className="panel overflow-hidden">
            <div
              className="relative cursor-pointer"
              onClick={() => {
                setCameraId(c.id);
                setConsoleOpen(true);
              }}
            >
              {live.has(c.id) ? (
                <LivePlayer
                  cameraId={c.id}
                  fallback={<CameraImage path={c.last_snapshot_path} />}
                />
              ) : (
                <CameraImage path={c.last_snapshot_path} />
              )}
              <div className="camera-overlay" />
              <div className="absolute left-4 right-4 top-4 flex justify-between">
                <span className="rounded bg-overlay px-2 py-1 text-[10px] text-chrome-foreground">
                  {c.name}
                </span>
                <span className="flex items-center gap-2 rounded bg-overlay px-2 py-1 text-[10px] text-chrome-foreground">
                  <span className={`status-dot ${c.status === "online" ? "" : "offline"}`} />
                  {c.status}
                </span>
              </div>
              <div className="absolute bottom-4 left-4 right-4 flex justify-between text-[10px] text-chrome-foreground">
                <span>{data.sites.find((s) => s.id === c.site_id)?.name}</span>
                <span>
                  {live.has(c.id)
                    ? "Live view"
                    : c.last_frame_at
                      ? new Date(c.last_frame_at).toLocaleTimeString()
                      : "No frame yet"}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 p-3">
              {data.assignments
                .filter((a) => a.camera_id === c.id)
                .map((a) => (
                  <span
                    key={a.detection_id}
                    className="rounded bg-primary/10 px-2 py-1 text-[9px] text-primary"
                  >
                    {data.detections.find((d) => d.id === a.detection_id)?.name}
                  </span>
                ))}
              <span className="ml-auto text-[10px] text-muted-foreground">
                Every {c.sampling_interval_sec}s
              </span>
            </div>
          </article>
        ))}
      </div>
      {consoleOpen && <TestConsole key={cameraId} preferred={cameraId} />}
    </>
  );
}
function TestConsole({ preferred }: { preferred: string }) {
  const { data } = useWorkspace(),
    auth = useVisionAuth(),
    qc = useQueryClient(),
    analyze = useServerFn(analyzeFrame),
    [cameraId, setCameraId] = useState(preferred || data?.cameras[0]?.id || ""),
    [source, setSource] = useState<"image" | "video" | "webcam" | null>(null),
    [media, setMedia] = useState(""),
    [busy, setBusy] = useState(false),
    [auto, setAuto] = useState(false),
    [interval, setIntervalValue] = useState(
      data?.cameras.find((c) => c.id === preferred)?.sampling_interval_sec ?? 10,
    ),
    [result, setResult] = useState<Awaited<ReturnType<typeof analyzeFrame>> | null>(null),
    [error, setError] = useState(""),
    video = useRef<HTMLVideoElement>(null),
    image = useRef<HTMLImageElement>(null),
    stream = useRef<MediaStream | null>(null),
    file = useRef<HTMLInputElement>(null),
    busyRef = useRef(false);
  useEffect(
    () => () => {
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );
  useEffect(
    () => () => {
      if (media.startsWith("blob:")) URL.revokeObjectURL(media);
    },
    [media],
  );
  useEffect(() => {
    if (cameraId || !data?.cameras[0]) return;
    setCameraId(data.cameras[0].id);
  }, [data, cameraId]);
  useEffect(() => {
    const camera = data?.cameras.find((c) => c.id === cameraId);
    if (!camera || !data) return;
    const assigned = data.assignments.filter((a) => a.camera_id === cameraId);
    const goals = data.priorities;
    const weights = data.detections
      .filter((d) => assigned.some((a) => a.detection_id === d.id))
      .map((d) =>
        goals && typeof goals === "object" && !Array.isArray(goals)
          ? Number(goals[d.goal] ?? 1)
          : 1,
      );
    setIntervalValue(cameraBudget(camera.sampling_interval_sec, Math.max(1, ...weights)));
  }, [cameraId, data?.priorities]);
  useEffect(() => {
    if (source === "webcam" && video.current && stream.current) {
      video.current.srcObject = stream.current;
      void video.current.play();
    }
  }, [source]);
  useEffect(() => {
    if (!auto) return;
    const timer = window.setInterval(() => {
      if (!busyRef.current) void run();
    }, interval * 1000);
    return () => window.clearInterval(timer);
  }, [auto, interval, source, cameraId]);
  async function webcam() {
    try {
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      setSource("webcam");
      setMedia("");
      if (video.current) {
        video.current.srcObject = stream.current;
        void video.current.play();
      }
      setError("");
    } catch {
      setError("Camera access was denied or no webcam is available. Upload a sample instead.");
    }
  }
  function frame() {
    const element = source === "image" ? image.current : video.current;
    if (!element) throw new Error("Choose an image, video or webcam first");
    const width = element instanceof HTMLImageElement ? element.naturalWidth : element.videoWidth,
      height = element instanceof HTMLImageElement ? element.naturalHeight : element.videoHeight;
    if (!width || !height) throw new Error("Wait for the frame to load");
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1024 / Math.max(width, height));
    canvas.width = width * scale;
    canvas.height = height * scale;
    canvas.getContext("2d")?.drawImage(element, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.8);
  }
  async function run() {
    if (!auth.user || !auth.org) {
      setAuto(false);
      auth.requestLogin();
      return;
    }
    if (!canReview(auth.role)) {
      setAuto(false);
      toast.error("Viewers can't run analysis. Ask an admin.");
      return;
    }
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      const r = await analyze({ data: { cameraId, frame: frame() } });
      setResult(r);
      await qc.invalidateQueries({ queryKey: ["vision", auth.org] });
      if (r.incidentId) toast.warning("Incident created · ready for review");
      if (r.emailError) toast.error(r.emailError);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Analysis failed");
      setAuto(false);
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  }
  async function baseline() {
    if (auth.role !== "admin") {
      toast.error("Only admins can set a baseline");
      return;
    }
    const c = data?.cameras.find((c) => c.id === cameraId);
    if (!c) return;
    try {
      const blob = await (await fetch(frame())).blob(),
        path = `${auth.org}/${c.site_id}/${c.id}/${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage
        .from("baselines")
        .upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw error;
      const saved = await supabase.from("cameras").update({ baseline_path: path }).eq("id", c.id);
      if (saved.error) throw saved.error;
      toast.success("Baseline captured");
      await qc.invalidateQueries({ queryKey: ["vision", auth.org] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Baseline failed");
    }
  }
  return (
    <section className="mt-8 border-t pt-7">
      <div className="mb-5 flex flex-wrap justify-between gap-3">
        <div>
          <h2 className="text-lg">Test Console</h2>
          <p className="mt-2 text-xs text-muted-foreground">
            Vision checks · baseline comparison · structured results
          </p>
        </div>
        <select
          aria-label="Test camera"
          value={cameraId}
          onChange={(e) => setCameraId(e.target.value)}
        >
          {data?.cameras.map((c) => (
            <option value={c.id} key={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <div className="mb-3 flex gap-2">
            <Button variant="outline" onClick={webcam}>
              <Camera />
              Use webcam
            </Button>
            <Button variant="outline" onClick={() => file.current?.click()}>
              <Upload />
              Upload sample
            </Button>
            <input
              type="file"
              className="hidden"
              ref={file}
              accept="image/*,video/*"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                stream.current?.getTracks().forEach((t) => t.stop());
                setMedia(URL.createObjectURL(f));
                setSource(f.type.startsWith("image/") ? "image" : "video");
                setError("");
              }}
            />
          </div>
          <div className="panel flex aspect-video items-center justify-center overflow-hidden bg-muted">
            {source === "image" ? (
              <img
                ref={image}
                src={media}
                alt="Uploaded analysis sample"
                className="h-full w-full object-contain"
              />
            ) : source ? (
              <video
                ref={video}
                src={source === "video" ? media : undefined}
                controls={source === "video"}
                autoPlay
                muted
                playsInline
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="text-center text-muted-foreground">
                <Camera className="mx-auto mb-3 size-8" />
                <p className="text-xs">No source selected</p>
              </div>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button disabled={busy || !source || !cameraId} onClick={run}>
              {busy ? <RefreshCw className="animate-spin" /> : <ScanLine />}
              {busy ? "Analyzing frame…" : "Analyze now"}
            </Button>
            <Button variant="outline" disabled={!source || busy} onClick={baseline}>
              <ImagePlus />
              Capture baseline
            </Button>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={auto}
                disabled={!source || busy}
                onChange={(e) => setAuto(e.target.checked)}
              />
              Auto-analyze
            </label>
            <input
              type="number"
              aria-label="Auto analysis interval"
              className="w-20"
              value={interval}
              min={5}
              onChange={(e) => setIntervalValue(Math.max(5, Number(e.target.value)))}
            />
            <span className="text-xs text-muted-foreground">seconds · paid AI checks</span>
          </div>
        </div>
        <div className="panel p-5">
          <h3 className="text-sm">Analysis result</h3>
          {busy ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              Inspecting frame and detection context…
            </div>
          ) : error ? (
            <div role="alert" className="mt-5 text-sm text-destructive">
              {error}
            </div>
          ) : result ? (
            <>
              <div className="my-5 flex flex-wrap gap-3">
                <span className="severity severity-medium">{result.disposition}</span>
                <span className="text-xs text-muted-foreground">
                  {Math.round(result.verdict.confidence * 100)}% confidence ·{" "}
                  {(result.latencyMs / 1000).toFixed(1)}s
                </span>
              </div>
              <p className="text-sm font-medium">{result.verdict.summary}</p>
              <p className="mt-3 text-xs leading-6 text-muted-foreground">
                {result.verdict.reasoning}
              </p>
              <p className="mt-4 text-xs text-accent-gold">
                {result.disposition === "pending"
                  ? "Waiting for another confirming frame."
                  : result.disposition === "quiet"
                    ? "Logged quietly · shadow mode or below live threshold."
                    : result.disposition === "clear"
                      ? "No matching incident found."
                      : result.disposition === "duplicate"
                        ? "Already reported within the last minute."
                        : "Incident saved to review queue."}
              </p>
              <details className="mt-6" open>
                <summary className="text-xs cursor-pointer">Raw JSON</summary>
                <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap text-[11px] text-muted-foreground">
                  {JSON.stringify(result.verdict, null, 2)}
                </pre>
              </details>
              <p className="mt-5 text-[10px] text-muted-foreground">
                {result.model} · {result.cost?.toFixed(4) ?? "—"} credits
              </p>
            </>
          ) : (
            <div className="py-20 text-center text-xs text-muted-foreground">
              Awaiting your first frame.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
