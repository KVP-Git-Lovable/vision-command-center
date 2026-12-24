import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Cctv, RefreshCw, ScanFace, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  addAllowedFace,
  latestCameraPicture,
  listAllowedFaces,
  removeAllowedFace,
} from "@/lib/vision/faces.functions";

/** Reads a picture file and returns a JPEG data URL no wider or taller than 1024 px. */
async function photoAsJpeg(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Photos of the people allowed at a camera. A rule of type "Unknown person
 * (face check)" on this camera raises an incident for anyone else; the
 * on-site Vision Relay does the face matching.
 */
export function AllowedFaces({ cameraId }: { cameraId: string }) {
  const qc = useQueryClient();
  const list = useServerFn(listAllowedFaces);
  const add = useServerFn(addAllowedFace);
  const remove = useServerFn(removeAllowedFace);
  const key = ["allowed-faces", cameraId];
  const faces = useQuery({ queryKey: key, queryFn: () => list({ data: { cameraId } }) });
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"webcam" | "camera" | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function save(photo?: string) {
    if (name.trim().length < 2) {
      toast.error("Type the person's name first");
      return false;
    }
    setBusy(true);
    try {
      qc.setQueryData(key, await add({ data: { cameraId, name: name.trim(), ...(photo ? { photo } : {}) } }));
      setName("");
      setMode(null);
      toast.success("Photo added. The relay picks it up within a minute.");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Photo could not be added");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function fromFile(file: File | undefined) {
    if (!file) return;
    await save(await photoAsJpeg(file));
    if (fileInput.current) fileInput.current.value = "";
  }

  return (
    <div className="rounded border p-3">
      <p className="flex items-center gap-2 text-xs"><ScanFace className="size-4 text-primary" /> Known people (face check, arrivals & exits)</p>
      <p className="mt-1 text-[10px] leading-4 text-muted-foreground">
        Used by an "Unknown person (face check)" rule on this camera (anyone whose face does not match these photos raises an incident) and by an "Arrivals and exits (face log)" rule (each time one of these people passes is logged with the time).
        Type the name, then take the picture from this camera (best), with your device's camera, or upload one. Face the camera, good light. Faces are matched on the office PC by the Vision Relay.
      </p>
      {faces.isError && <p className="mt-2 text-[10px] text-destructive">{faces.error instanceof Error ? faces.error.message : "Photos unavailable"}</p>}
      <div className="mt-3 flex flex-wrap gap-3">
        {(faces.data ?? []).map((f) => (
          <figure key={f.file} className="w-20 text-center">
            {f.url ? <img src={f.url} alt={f.name} className="h-20 w-20 rounded object-cover" /> : <div className="h-20 w-20 rounded bg-muted" />}
            <figcaption className="mt-1 truncate text-[10px]" title={f.name}>{f.name}</figcaption>
            <Button type="button" size="sm" variant="ghost" title={`Remove ${f.name}`} onClick={async () => {
              if (!window.confirm(`Remove ${f.name} from this camera's known people?`)) return;
              try { qc.setQueryData(key, await remove({ data: { cameraId, file: f.file } })); }
              catch (error) { toast.error(error instanceof Error ? error.message : "Could not remove photo"); }
            }}><Trash2 /></Button>
          </figure>
        ))}
        {faces.data?.length === 0 && <p className="text-[10px] text-muted-foreground">No photos yet.</p>}
      </div>
      <div className="mt-3 grid gap-2">
        <input placeholder="Person's name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
        <div className="grid grid-cols-3 gap-2">
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setMode(mode === "camera" ? null : "camera")} title="Use the latest picture from this CCTV camera"><Cctv /> From camera</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setMode(mode === "webcam" ? null : "webcam")} title="Take a photo with this computer's or phone's camera"><Camera /> Take photo</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}><Upload /> Upload</Button>
        </div>
        <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => void fromFile(e.target.files?.[0])} />
        {mode === "camera" && <CameraPicture cameraId={cameraId} busy={busy} onUse={(photo) => void save(photo)} onClose={() => setMode(null)} />}
        {mode === "webcam" && <Webcam busy={busy} onUse={(photo) => void save(photo)} onClose={() => setMode(null)} />}
      </div>
    </div>
  );
}

/**
 * The CCTV camera's latest picture. Checks every few seconds for a newer one
 * and shows it; "Use this picture" saves exactly the picture on screen.
 */
function CameraPicture({ cameraId, busy, onUse, onClose }: { cameraId: string; busy: boolean; onUse: (photo?: string) => void; onClose: () => void }) {
  const latest = useServerFn(latestCameraPicture);
  const picture = useQuery({
    queryKey: ["latest-camera-picture", cameraId],
    queryFn: () => latest({ data: { cameraId } }),
    refetchInterval: 5000,
  });
  const [shown, setShown] = useState<{ src: string; at: string | null } | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const url = picture.data?.url ?? null;
  const at = picture.data?.at ?? null;
  useEffect(() => {
    if (picture.dataUpdatedAt) setCheckedAt(new Date(picture.dataUpdatedAt));
  }, [picture.dataUpdatedAt]);
  // Download each new picture once (never a cached copy) and keep it as data,
  // so the picture saved is the one on screen.
  useEffect(() => {
    if (!url || (shown && shown.at === at)) return;
    let cancelled = false;
    setLoading(true);
    fetch(url, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.blob();
      })
      .then((blob) => new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      }))
      .then((src) => { if (!cancelled) setShown({ src, at }); })
      .catch(() => { if (!cancelled) setShown({ src: url, at }); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, at]);
  const refreshing = picture.isFetching || loading;
  const savable = shown?.src.startsWith("data:image/jpeg;base64,") && shown.src.length < 4_000_000;
  return (
    <div className="rounded border p-2">
      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span>
          Ask the person to stand facing the camera. The camera sends a new picture about every 30 seconds; it appears here by itself.
          {shown?.at ? ` Picture from ${new Date(shown.at).toLocaleTimeString()}.` : ""}
          {checkedAt ? ` Checked ${checkedAt.toLocaleTimeString()}.` : ""}
        </span>
        <span className="flex shrink-0">
          <Button type="button" size="icon" variant="ghost" title="Check for a newer picture" disabled={refreshing} onClick={() => void picture.refetch()}><RefreshCw className={refreshing ? "animate-spin" : ""} /></Button>
          <Button type="button" size="icon" variant="ghost" title="Close" onClick={onClose}><X /></Button>
        </span>
      </div>
      {shown
        ? <img src={shown.src} alt="Latest camera picture" className="mt-2 w-full rounded" />
        : <p className="mt-2 text-[10px] text-muted-foreground">{picture.isLoading || loading ? "Loading…" : "This camera has not sent a picture yet. Check that the Vision Relay is running."}</p>}
      <Button type="button" size="sm" className="mt-2 w-full" disabled={busy || !shown} onClick={() => onUse(savable ? shown!.src : undefined)}>{busy ? "Adding…" : "Use this picture"}</Button>
    </div>
  );
}

/** Live view from this device's camera with a capture button. */
function Webcam({ busy, onUse, onClose }: { busy: boolean; onUse: (photo: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const [shot, setShot] = useState<string | null>(null);
  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        if (video.current) { video.current.srcObject = s; void video.current.play(); }
      })
      .catch(() => setError("Camera not available. Allow camera access in the browser, or use Upload."));
    if (!navigator.mediaDevices) setError("This browser cannot open a camera here. Use Upload instead.");
    return () => { cancelled = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  function capture() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")?.drawImage(v, 0, 0);
    setShot(canvas.toDataURL("image/jpeg", 0.9));
  }
  return (
    <div className="rounded border p-2">
      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span>Face the camera in good light, no cap or sunglasses.</span>
        <Button type="button" size="icon" variant="ghost" title="Close" onClick={onClose}><X /></Button>
      </div>
      {error && <p className="mt-2 text-[10px] text-destructive">{error}</p>}
      {shot && <img src={shot} alt="Captured photo" className="mt-2 w-full rounded" />}
      <video ref={video} playsInline muted className={`mt-2 w-full rounded bg-black ${shot ? "hidden" : ""}`} />
      <div className="mt-2 grid grid-cols-2 gap-2">
        {shot
          ? <Button type="button" size="sm" variant="outline" onClick={() => setShot(null)}>Retake</Button>
          : <Button type="button" size="sm" variant="outline" disabled={!!error} onClick={capture}><Camera /> Capture</Button>}
        <Button type="button" size="sm" disabled={busy || !shot} onClick={() => shot && onUse(shot)}>{busy ? "Adding…" : "Use this photo"}</Button>
      </div>
    </div>
  );
}
