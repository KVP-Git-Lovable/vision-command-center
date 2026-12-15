import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { readWorkspace } from "@/lib/vision/data";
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
  const [url, setUrl] = useState("");
  useEffect(() => {
    let mounted = true;
    if (path)
      void supabase.storage
        .from(bucket)
        .createSignedUrl(path, 1800)
        .then(({ data }) => {
          if (mounted) setUrl(data?.signedUrl ?? "");
        });
    else setUrl("");
    return () => {
      mounted = false;
    };
  }, [path, bucket]);
  return url ? (
    <img
      className={className}
      src={url}
      alt="Camera snapshot"
    />
  ) : (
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
