import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Camera,
  Clock,
  AlertTriangle,
  Users,
  Bell,
  Check,
  X,
  ArrowUpRight,
  Activity,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CameraImage, Severity, useWorkspace, age } from "@/components/vision/shared";
import { IncidentDrawer, quickReview, type Incident } from "@/components/vision/incident-drawer";
import { useVisionAuth } from "@/components/vision/auth";
import { CostPanel } from "@/components/vision/cost-panel";
import { useQueryClient } from "@tanstack/react-query";
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Command Center · Quickapp Vision" },
      { name: "description", content: "Live CCTV triage, incident KPIs and site insights." },
      { property: "og:title", content: "Quickapp Vision Command Center" },
      { property: "og:description", content: "Live AI CCTV triage for control rooms." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CommandCenter,
});
function CommandCenter() {
  const { data, isLoading, error } = useWorkspace(),
    auth = useVisionAuth(),
    qc = useQueryClient(),
    [selected, setSelected] = useState<Incident | null>(null);
  const stats = useMemo(() => {
    if (!data) return null;
    const today = data.incidents.filter(
      (i) => new Date(i.detected_at).toDateString() === new Date().toDateString(),
    );
    const reviewed = today
      .filter((i) => i.reviewed_at)
      .map(
        (i) =>
          (new Date(i.reviewed_at ?? i.detected_at).getTime() - new Date(i.detected_at).getTime()) /
          60000,
      )
      .sort((a, b) => a - b);
    return {
      today,
      online: data.cameras.filter((c) => c.status === "online").length,
      critical: today.filter((i) => i.severity === "critical").length,
      unreviewed: today.filter((i) => i.status === "unreviewed").length,
      median: reviewed.length ? Math.round(reviewed[Math.floor(reviewed.length / 2)] ?? 0) : null,
      footfall: today.reduce((a, i) => a + i.people_count, 0),
    };
  }, [data]);
  if (isLoading)
    return (
      <p className="py-24 text-center text-sm text-muted-foreground">Loading command center…</p>
    );
  if (error || !data || !stats)
    return (
      <p className="py-24 text-center text-sm text-destructive">
        Command center could not load. Refresh to try again.
      </p>
    );
  const feed = data.incidents
      .filter((i) => i.status === "unreviewed")
      .sort((a, b) => b.risk_score - a.risk_score),
    busiest = data.cameras
      .map((c) => ({ c, n: stats.today.filter((i) => i.camera_id === c.id).length }))
      .sort((a, b) => b.n - a.n)[0];
  return (
    <>
      <div className="copilot-ticker -mx-7 -mt-7 mb-7 flex items-center gap-4 overflow-x-auto px-7 py-3 text-xs">
        <span className="flex shrink-0 items-center gap-2 font-semibold uppercase text-copilot-ticker-label">
          <Activity className="size-4" />
          Live insight
        </span>
        <span className="font-semibold text-copilot-ticker-name">
          {busiest?.c.name ?? "No cameras"}
        </span>
        <span className="text-copilot-ticker-metric">{busiest?.n ?? 0} incidents today</span>
        <span className="text-copilot-ticker-metric">•</span>
        <span className="font-semibold text-copilot-ticker-name">Review queue</span>
        <span className="text-copilot-ticker-metric">{feed.length} awaiting triage</span>
      </div>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="section-label">
            {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
          </p>
          <h1 className="mt-2 text-2xl">Command Center</h1>
        </div>
        <p className="text-xs text-muted-foreground">
          Automatic triage · Human verification required
        </p>
      </div>
      <section className="mb-7 grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[
          [Camera, "Cameras online", `${stats.online}/${data.cameras.length}`, "Live sources"],
          [Bell, "Unreviewed today", stats.unreviewed, "Needs operator"],
          [AlertTriangle, "Critical", stats.critical, "Today"],
          [
            Clock,
            "Median time-to-review",
            stats.median === null ? "—" : `${stats.median}m`,
            "Today",
          ],
          [Users, "Footfall", stats.footfall, "People in incidents"],
        ].map(([Icon, label, value, hint]) => {
          const I = Icon as typeof Camera;
          return (
            <div key={String(label)} className="panel p-5">
              <div className="flex justify-between text-xs text-muted-foreground">
                {String(label)}
                <I className="size-4" />
              </div>
              <p className="mt-4 text-3xl font-semibold">{String(value)}</p>
              <p className="mt-2 text-[10px] text-muted-foreground">{String(hint)}</p>
            </div>
          );
        })}
      </section>
      <CostPanel data={data} />
      <div className="grid gap-7 xl:grid-cols-[1.85fr_1fr]">
        <section className="panel overflow-hidden">
          <div className="flex items-center justify-between border-b p-5">
            <div>
              <h2 className="text-sm">Live triage feed</h2>
              <p className="mt-1 text-xs text-muted-foreground">Highest risk first</p>
            </div>
            <span className="flex items-center gap-2 text-xs text-success">
              <span className="status-dot pulse" />
              Live
            </span>
          </div>
          {!feed.length && (
            <div className="p-12 text-center text-sm text-muted-foreground">
              Queue clear. New alerts appear here instantly.
            </div>
          )}
          {feed.map((i) => {
            const camera = data.cameras.find((c) => c.id === i.camera_id),
              site = data.sites.find((s) => s.id === i.site_id);
            return (
              <article key={i.id} className="triage-row flex gap-5 border-b p-5 last:border-0">
                <button
                  className="triage-image relative w-56 shrink-0 overflow-hidden rounded"
                  onClick={() => setSelected(i)}
                >
                  <CameraImage path={i.snapshot_path} demo={i.demo_image} />
                  <span className="absolute left-2 top-2 rounded bg-overlay px-2 py-1 text-[9px]">
                    {camera?.name}
                  </span>
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex gap-2">
                        <Severity value={i.severity} />
                        <span className="text-[10px] text-muted-foreground">{site?.name}</span>
                      </div>
                      <button
                        onClick={() => setSelected(i)}
                        className="mt-3 text-left text-sm font-semibold hover:underline"
                      >
                        {i.summary}
                      </button>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {age(i.detected_at)}
                    </span>
                  </div>
                  <p className="mt-3 line-clamp-2 text-xs leading-5 text-muted-foreground">
                    {i.reasoning}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() =>
                        quickReview(i, "verified", auth, () =>
                          qc.invalidateQueries({ queryKey: ["vision", auth.org] }),
                        )
                      }
                    >
                      <Check />
                      Verify
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setSelected(i)}>
                      <X />
                      False positive
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        quickReview(i, "escalated", auth, () =>
                          qc.invalidateQueries({ queryKey: ["vision", auth.org] }),
                        )
                      }
                    >
                      <ArrowUpRight />
                      Escalate
                    </Button>
                    <span className="ml-auto text-[10px] text-muted-foreground">
                      {Math.round(i.confidence * 100)}% confidence
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
        <aside className="space-y-7">
          <Chart incidents={stats.today} />
          <section className="panel p-5">
            <h2 className="text-sm">Severity mix</h2>
            {["critical", "high", "medium", "low"].map((s) => {
              const n = stats.today.filter((i) => i.severity === s).length;
              return (
                <div key={s} className="mt-4">
                  <div className="mb-2 flex justify-between text-xs">
                    <span>{s}</span>
                    <span>{n}</span>
                  </div>
                  <div className="h-1.5 rounded bg-muted">
                    <div
                      className={`h-full rounded severity-${s}`}
                      style={{
                        width: `${stats.today.length ? (n / stats.today.length) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </section>
        </aside>
      </div>
      <IncidentDrawer incident={selected} onClose={() => setSelected(null)} />
    </>
  );
}
function Chart({ incidents }: { incidents: Incident[] }) {
  const hours = Array.from({ length: 12 }, (_, i) => {
    const h = (new Date().getHours() - 11 + i + 24) % 24;
    const items = incidents.filter((x) => new Date(x.detected_at).getHours() === h);
    return {
      h,
      critical: items.filter((x) => x.severity === "critical").length,
      high: items.filter((x) => x.severity === "high").length,
      medium: items.filter((x) => ["medium", "low"].includes(x.severity)).length,
    };
  });
  const max = Math.max(1, ...hours.map((h) => h.critical + h.high + h.medium));
  return (
    <section className="panel p-5">
      <h2 className="text-sm">Incidents by hour</h2>
      <svg viewBox="0 0 360 170" className="mt-5 w-full" role="img" aria-label="Incidents by hour">
        {[20, 65, 110, 155].map((y) => (
          <line key={y} x1="0" x2="360" y1={y} y2={y} className="grid-line" />
        ))}
        {hours.map((h, i) => {
          let y = 155;
          return (
            <g key={i}>
              {(["medium", "high", "critical"] as const).map((k) => {
                const height = (h[k] / max) * 125;
                y -= height;
                return (
                  <rect
                    key={k}
                    x={i * 30 + 8}
                    y={y}
                    width="14"
                    height={height}
                    className={`chart-${k}`}
                  />
                );
              })}
              <text x={i * 30 + 15} y="168" textAnchor="middle" fontSize="8" fill="currentColor">
                {h.h}
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}
