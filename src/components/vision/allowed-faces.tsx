import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Cctv, RefreshCw, ScanFace, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  addAllowedFace,
  dismissFaceSnap,
  latestCameraPicture,
  listAllowedFaces,
  listFaceSnaps,
  removeAllowedFace,
  teachFaceSnap,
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

  const teach = useServerFn(teachFaceSnap);
  /** Saves a snap of someone the relay saw at this camera under the typed name. */
  async function saveSnap(file: string) {
    if (name.trim().length < 2) {
      toast.error("Type the person's name first");
      return;
    }
    setBusy(true);
    try {
      const result = await teach({ data: { cameraId, file, name: name.trim() } });
      qc.setQueryData(key, result.faces);
      qc.setQueryData(["face-snaps", cameraId], result.snaps);
      setName("");
      setMode(null);
      toast.success("Photo added. The relay picks it up within a minute.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Photo could not be added");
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
      <UnrecognisedFaces cameraId={cameraId} names={[...new Set((faces.data ?? []).map((f) => f.name))]} />
      <div className="mt-3 grid gap-2">
        <input placeholder="Person's name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
        <div className="grid grid-cols-3 gap-2">
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setMode(mode === "camera" ? null : "camera")} title="Use the latest picture from this CCTV camera"><Cctv /> From camera</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setMode(mode === "webcam" ? null : "webcam")} title="Take a photo with this computer's or phone's camera"><Camera /> Take photo</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}><Upload /> Upload</Button>
        </div>
        <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => void fromFile(e.target.files?.[0])} />
        {mode === "camera" && <CameraPicture cameraId={cameraId} busy={busy} onUse={() => void save()} onUseSnap={(file) => void saveSnap(file)} onClose={() => setMode(null)} />}
        {mode === "webcam" && <Webcam busy={busy} onUse={(photo) => void save(photo)} onClose={() => setMode(null)} />}
      </div>
    </div>
  );
}

/** The CCTV camera's latest picture, refreshed every few seconds. */
function CameraPicture({ cameraId, busy, onUse, onUseSnap, onClose }: { cameraId: string; busy: boolean; onUse: () => void; onUseSnap: (file: string) => void; onClose: () => void }) {
  const latest = useServerFn(latestCameraPicture);
  const listSnaps = useServerFn(listFaceSnaps);
  const picture = useQuery({
    queryKey: ["latest-camera-picture", cameraId],
    queryFn: () => latest({ data: { cameraId } }),
    refetchInterval: 5000,
  });
  // Faces the relay saw walking past, newest first: no waiting for the next picture.
  const snaps = useQuery({
    queryKey: ["face-snaps", cameraId],
    queryFn: () => listSnaps({ data: { cameraId } }),
    refetchInterval: 10000,
  });
  const [picked, setPicked] = useState<string | null>(null);
  const recent = (snaps.data ?? []).slice(0, 12);
  return (
    <div className="rounded border p-2">
      {recent.length > 0 && (
        <div className="mb-3">
          <p className="text-[10px] text-muted-foreground">People seen at this camera (newest first, updates by itself). Tap the face of the person whose name you typed, then save it.</p>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {recent.map((s) => (
              <button key={s.file} type="button" onClick={() => setPicked(picked === s.file ? null : s.file)} className={`shrink-0 rounded border-2 ${picked === s.file ? "border-primary" : "border-transparent"}`} title={new Date(s.seenAt).toLocaleString()}>
                {s.url ? <img src={s.url} alt="Face seen at this camera" className="h-20 w-20 rounded object-cover" /> : <div className="h-20 w-20 rounded bg-muted" />}
                <span className="block text-[10px] text-muted-foreground">{new Date(s.seenAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
              </button>
            ))}
          </div>
          <Button type="button" size="sm" className="mt-2 w-full" disabled={busy || !picked} onClick={() => picked && onUseSnap(picked)}>{busy ? "Adding…" : picked ? "Save this face" : "Tap a face above"}</Button>
          <p className="mt-3 text-[10px] text-muted-foreground">Or use the camera's latest full picture:</p>
        </div>
      )}
      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span>Ask the person to stand facing the camera (movement at the door sends a fresh picture).{picture.data?.at ? ` Picture from ${new Date(picture.data.at).toLocaleTimeString()}.` : ""}</span>
        <span className="flex shrink-0">
          <Button type="button" size="icon" variant="ghost" title="Refresh" onClick={() => void picture.refetch()}><RefreshCw /></Button>
          <Button type="button" size="icon" variant="ghost" title="Close" onClick={onClose}><X /></Button>
        </span>
      </div>
      {picture.data?.url
        ? <img src={picture.data.url} alt="Latest camera picture" className="mt-2 w-full rounded" />
        : <p className="mt-2 text-[10px] text-muted-foreground">{picture.isLoading ? "Loading…" : "This camera has not sent a picture yet. Check that the Vision Relay is running."}</p>}
      <Button type="button" size="sm" className="mt-2 w-full" disabled={busy || !picture.data?.url} onClick={onUse}>{busy ? "Adding…" : "Use this picture"}</Button>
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

/**
 * Faces the relay saw at this camera but could not recognise. Saying who it
 * was turns the snap into a photo of that person from this camera's own
 * angle, which matches far better than a photo taken face-on.
 */
function UnrecognisedFaces({ cameraId, names }: { cameraId: string; names: string[] }) {
  const qc = useQueryClient();
  const list = useServerFn(listFaceSnaps);
  const teach = useServerFn(teachFaceSnap);
  const dismiss = useServerFn(dismissFaceSnap);
  const key = ["face-snaps", cameraId];
  const snaps = useQuery({ queryKey: key, queryFn: () => list({ data: { cameraId } }), refetchInterval: 60000 });
  const [busy, setBusy] = useState<string | null>(null);
  if (!snaps.data?.length) return null;
  async function act(file: string, name?: string) {
    setBusy(file);
    try {
      if (name) {
        const result = await teach({ data: { cameraId, file, name } });
        qc.setQueryData(["allowed-faces", cameraId], result.faces);
        qc.setQueryData(key, result.snaps);
        toast.success(`Saved as ${name}. The relay picks it up within a minute.`);
      } else {
        qc.setQueryData(key, await dismiss({ data: { cameraId, file } }));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="mt-4 border-t pt-3">
      <p className="text-xs">Faces not recognised ({snaps.data.length})</p>
      <p className="mt-1 text-[10px] leading-4 text-muted-foreground">
        Seen by this camera but not matched to anyone. If you know who it is, tap the name: the picture becomes one of their photos, taken from this camera's angle, so they are recognised more easily next time. Only save clear pictures of the right person; remove the rest.
      </p>
      <div className="mt-2 flex flex-wrap gap-3">
        {snaps.data.map((s) => (
          <figure key={s.file} className="w-28 text-center">
            {s.url ? <img src={s.url} alt="Unrecognised face" className="h-28 w-28 rounded object-cover" /> : <div className="h-28 w-28 rounded bg-muted" />}
            <figcaption className="mt-1 text-[10px] text-muted-foreground">
              {new Date(s.seenAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            </figcaption>
            <div className="mt-1 grid gap-1">
              {names.map((n) => (
                <Button key={n} type="button" size="sm" variant="outline" className="h-6 text-[10px]" disabled={busy === s.file} onClick={() => void act(s.file, n)}>This is {n}</Button>
              ))}
              <Button type="button" size="sm" variant="ghost" className="h-6 text-[10px]" disabled={busy === s.file} onClick={() => void act(s.file)}><Trash2 /> Remove</Button>
            </div>
          </figure>
        ))}
      </div>
    </div>
  );
}
