import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Sparkles, Search, SlidersHorizontal, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeading, Severity, useWorkspace, CameraImage, age } from "@/components/vision/shared";
import { IncidentDrawer, type Incident } from "@/components/vision/incident-drawer";
import { searchIncidents } from "@/lib/vision/functions";
import { useServerFn } from "@tanstack/react-start";
import { useVisionAuth } from "@/components/vision/auth";
import { toast } from "sonner";
export const Route = createFileRoute("/incidents")({
  head: () => ({
    meta: [
      { title: "Incidents · Quickapp Vision" },
      { name: "description", content: "Search, filter and review AI CCTV incidents." },
      { property: "og:title", content: "Quickapp Vision Incidents" },
      { property: "og:description", content: "Incident evidence, reasoning and audit history." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Incidents,
});
function Incidents() {
  const { data, isLoading } = useWorkspace(),
    [selected, setSelected] = useState<Incident | null>(null),
    [search, setSearch] = useState(""),
    [site, setSite] = useState(""),
    [camera, setCamera] = useState(""),
    [detection, setDetection] = useState(""),
    [severity, setSeverity] = useState(""),
    [status, setStatus] = useState(""),
    [date, setDate] = useState(""),
    [busy, setBusy] = useState(false),
    [query, setQuery] = useState(""),
    auth = useVisionAuth(),
    searchFn = useServerFn(searchIncidents);
  const filtered =
    data?.incidents.filter((i) => {
      const c = data.cameras.find((c) => c.id === i.camera_id),
        s = data.sites.find((s) => s.id === i.site_id),
        d = data.detections.find((d) => d.id === i.detection_id);
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      return (
        (!site || i.site_id === site) &&
        (!camera || i.camera_id === camera) &&
        (!detection || i.detection_id === detection) &&
        (!severity || i.severity === severity) &&
        (!status || i.status === status) &&
        (!date || i.detected_at.slice(0, 10) === date) &&
        words.every((w) =>
          `${i.summary} ${c?.name} ${s?.name} ${d?.name}`.toLowerCase().includes(w),
        )
      );
    }) ?? [];
  async function copilot() {
    if (!auth.user) {
      auth.requestLogin();
      return;
    }
    setBusy(true);
    try {
      const f = await searchFn({ data: { text: search } });
      setSeverity(f.severity);
      setStatus(f.status);
      setQuery(f.query);
      if (f.days === 1) setDate(new Date().toISOString().slice(0, 10));
      else if (f.days === 2) setDate(new Date(Date.now() - 86400000).toISOString().slice(0, 10));
      else setDate("");
      toast.success("Search filters applied");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Search unavailable");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeading
        title="Incidents"
        subtitle={`${data?.incidents.length ?? 0} incidents · evidence, context and accountability`}
      />
      <div className="copilot-chrome mb-6 flex flex-wrap items-center gap-4 rounded-lg px-5 py-4">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Sparkles className="size-4 text-accent-gold" />
          Vision Copilot
        </div>
        <form
          className="flex min-w-0 flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void copilot();
          }}
        >
          <input
            className="min-w-0 flex-1"
            aria-label="Ask Vision Copilot"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Unreviewed high-severity PPE incidents at Pune…"
          />
          <Button disabled={busy || search.length < 3} size="icon" title="Search with Copilot">
            <ArrowUpRight />
          </Button>
        </form>
      </div>
      <div className="mb-5 flex flex-wrap gap-3">
        <select aria-label="Filter site" value={site} onChange={(e) => setSite(e.target.value)}>
          <option value="">All sites</option>
          {data?.sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter camera"
          value={camera}
          onChange={(e) => setCamera(e.target.value)}
        >
          <option value="">All cameras</option>
          {data?.cameras.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter detection"
          value={detection}
          onChange={(e) => setDetection(e.target.value)}
        >
          <option value="">All detections</option>
          {data?.detections.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter severity"
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
        >
          <option value="">All severities</option>
          {["critical", "high", "medium", "low"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Filter status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All statuses</option>
          {["unreviewed", "verified", "false_positive", "escalated", "resolved"].map((s) => (
            <option value={s} key={s}>
              {s.replace("_", " ")}
            </option>
          ))}
        </select>
        <input
          aria-label="Incident date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <input
          aria-label="Search incidents"
          placeholder="Search incidents"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button
          variant="ghost"
          onClick={() => {
            setSite("");
            setCamera("");
            setDetection("");
            setSeverity("");
            setStatus("");
            setDate("");
            setQuery("");
          }}
        >
          Clear
        </Button>
      </div>
      <div className="panel hidden overflow-x-auto md:block">
        <table className="w-full min-w-[900px] text-left text-xs">
          <thead className="border-b bg-muted/40 text-muted-foreground">
            <tr>
              {["Incident", "Camera / Site", "Detection", "Severity", "Status", "Detected", ""].map(
                (h, i) => (
                  <th key={i} className="px-5 py-4 font-medium">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {filtered.map((i) => (
              <tr
                key={i.id}
                className="cursor-pointer border-b transition-colors hover:bg-muted/60"
                onClick={() => setSelected(i)}
              >
                <td className="max-w-[300px] px-5 py-4">
                  <div className="flex items-center gap-3">
                    <div className="w-16 shrink-0 overflow-hidden rounded">
                      <CameraImage path={i.snapshot_path} demo={i.demo_image} />
                    </div>
                    <span className="font-medium leading-5">{i.summary}</span>
                  </div>
                </td>
                <td className="px-5 py-4">
                  <p>{data?.cameras.find((c) => c.id === i.camera_id)?.name}</p>
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    {data?.sites.find((s) => s.id === i.site_id)?.name}
                  </p>
                </td>
                <td className="px-5 py-4">
                  {data?.detections.find((d) => d.id === i.detection_id)?.name}
                </td>
                <td className="px-5 py-4">
                  <Severity value={i.severity} />
                </td>
                <td className="px-5 py-4">
                  <Severity value={i.status} />
                </td>
                <td className="px-5 py-4 text-muted-foreground">{age(i.detected_at)}</td>
                <td className="px-5">
                  <Button variant="ghost" size="icon" title="Open incident">
                    <ArrowUpRight />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && (
          <p className="p-16 text-center text-sm text-muted-foreground">
            {isLoading ? "Loading incidents…" : "No incidents match these filters."}
          </p>
        )}
      </div>
      <div className="space-y-3 md:hidden">
        {filtered.map((i) => (
          <article key={i.id} className="panel overflow-hidden">
            <CameraImage path={i.snapshot_path} demo={i.demo_image} />
            <div className="p-4">
              <div className="flex justify-between">
                <Severity value={i.severity} />
                <span className="text-xs text-muted-foreground">{age(i.detected_at)}</span>
              </div>
              <h2 className="mt-3 text-sm">{i.summary}</h2>
              <p className="mt-2 text-xs text-muted-foreground">
                {data?.cameras.find((c) => c.id === i.camera_id)?.name}
              </p>
              <div className="mt-4 flex justify-between">
                <Severity value={i.status} />
                <Button size="sm" variant="outline" onClick={() => setSelected(i)}>
                  Review
                  <ArrowUpRight />
                </Button>
              </div>
            </div>
          </article>
        ))}
        {!filtered.length && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No incidents match these filters.
          </p>
        )}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Showing {filtered.length} of {data?.incidents.length ?? 0} latest incidents
      </p>
      <IncidentDrawer incident={selected} onClose={() => setSelected(null)} />
    </>
  );
}
