import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { readWorkspace } from "@/lib/vision/data";
import { cachedSnapshotUrl, forgetSnapshotUrl, snapshotUrl } from "@/lib/vision/snapshot-urls";
import { useVisionAuth } from "./auth";
import { Camera } from "lucide-react";
export function useWorkspace() {
  const { org } = useVisionAuth();
  return useQuery({
    queryKey: ["vision", org],
    queryFn: () => readWorkspace(supabase, org),
    enabled: !!org,
    staleTime: 30_000,
  });
}
export function Severity({ value }: { value: string }) {
  return <span className={`severity severity-${value}`}>{value.replace("_", " ")}</span>;
}
export function CameraImage({
  path,
  bucket = "incident-snapshots",
  className = "camera-image",
}: {
  path?: string | null;
  bucket?: string;
  className?: string;
}) {
  const key = path ? `${bucket}/${path}` : "";
  const [loaded, setLoaded] = useState<{ key: string; url: string } | null>(null);
  // The picture whose link was already renewed after failing to load, so it is tried only once.
  const renewed = useRef("");
  useEffect(() => {
    if (!path) return;
    // Hold on to a remembered link: it may drop out of the cache while the picture is on screen.
    const cached = cachedSnapshotUrl(bucket, path);
    if (cached) {
      setLoaded({ key, url: cached });
      return;
    }
    let mounted = true;
    void snapshotUrl(bucket, path).then((url) => {
      if (mounted) setLoaded({ key, url });
    });
    return () => {
      mounted = false;
    };
  }, [path, bucket, key]);
  // Keep the link already on screen; otherwise use a remembered one so the picture shows at once.
  const current = loaded?.key === key ? loaded : null;
  const url = path ? current?.url || cachedSnapshotUrl(bucket, path) : "";
  if (url)
    return (
      <img
        className={className}
        src={url}
        alt="Camera snapshot"
        loading="lazy"
        decoding="async"
        onError={() => {
          if (!path || renewed.current === key) return;
          renewed.current = key;
          forgetSnapshotUrl(bucket, path);
          void snapshotUrl(bucket, path).then((next) =>
            setLoaded((prev) => (prev && prev.key !== key ? prev : { key, url: next })),
          );
        }}
      />
    );
  if (path && !current) return <div className={`${className} bg-muted`} />;
  return (
    <div className={`${className} flex items-center justify-center bg-muted text-muted-foreground`}>
      <Camera className="size-8" />
      <span className="ml-3 text-xs">No frame yet</span>
    </div>
  );
}
export function PageHeading({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl">{title}</h1>
        <p className="mt-2 text-xs text-muted-foreground">{subtitle}</p>
      </div>
      <div className="flex items-center gap-3">{children}</div>
    </div>
  );
}
export function age(time: string) {
  const min = Math.max(0, Math.floor((Date.now() - new Date(time).getTime()) / 60000));
  return min < 1 ? "Just now" : min < 60 ? `${min}m ago` : `${Math.floor(min / 60)}h ago`;
}
