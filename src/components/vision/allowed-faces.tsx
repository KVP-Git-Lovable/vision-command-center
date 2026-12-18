import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ScanFace, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { addAllowedFace, listAllowedFaces, removeAllowedFace } from "@/lib/vision/faces.functions";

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
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload() {
    if (!file || name.trim().length < 2) {
      toast.error("Add the person's name and a photo");
      return;
    }
    setBusy(true);
    try {
      const photo = await photoAsJpeg(file);
      qc.setQueryData(key, await add({ data: { cameraId, name: name.trim(), photo } }));
      setName("");
      setFile(null);
      toast.success("Photo added. The relay picks it up within a minute.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Photo could not be added");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded border p-3">
      <p className="flex items-center gap-2 text-xs"><ScanFace className="size-4 text-primary" /> Allowed people (face check)</p>
      <p className="mt-1 text-[10px] leading-4 text-muted-foreground">
        Used by an "Unknown person (face check)" rule on this camera: anyone whose face does not match these photos raises an incident.
        Use a clear, front-facing photo, ideally taken by this camera. Faces are matched on the office PC by the Vision Relay.
      </p>
      {faces.isError && <p className="mt-2 text-[10px] text-destructive">{faces.error instanceof Error ? faces.error.message : "Photos unavailable"}</p>}
      <div className="mt-3 flex flex-wrap gap-3">
        {(faces.data ?? []).map((f) => (
          <figure key={f.file} className="w-20 text-center">
            {f.url ? <img src={f.url} alt={f.name} className="h-20 w-20 rounded object-cover" /> : <div className="h-20 w-20 rounded bg-muted" />}
            <figcaption className="mt-1 truncate text-[10px]" title={f.name}>{f.name}</figcaption>
            <Button type="button" size="sm" variant="ghost" title={`Remove ${f.name}`} onClick={async () => {
              if (!window.confirm(`Remove ${f.name} from the allowed people?`)) return;
              try { qc.setQueryData(key, await remove({ data: { cameraId, file: f.file } })); }
              catch (error) { toast.error(error instanceof Error ? error.message : "Could not remove photo"); }
            }}><Trash2 /></Button>
          </figure>
        ))}
        {faces.data?.length === 0 && <p className="text-[10px] text-muted-foreground">No photos yet.</p>}
      </div>
      <div className="mt-3 grid gap-2">
        <input placeholder="Person's name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
        <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void upload()}><Upload /> {busy ? "Adding…" : "Add photo"}</Button>
      </div>
    </div>
  );
}
