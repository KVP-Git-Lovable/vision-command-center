import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, Download, LogIn, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeading, useWorkspace } from "@/components/vision/shared";
import { useVisionAuth } from "@/components/vision/auth";
import { listFaceLog } from "@/lib/vision/face-log.functions";
import { dayInZone } from "@/lib/vision/faces";

export const Route = createFileRoute("/arrivals")({
  head: () => ({
    meta: [
      { title: "Arrivals & exits · Quickapp Vision" },
      {
        name: "description",
        content: "When known people came in and left, recognised by face at the entrance.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ArrivalsPage,
});

function shiftDay(day: string, by: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

function ArrivalsPage() {
  const auth = useVisionAuth();
  const { data: workspace } = useWorkspace();
  const timezone = workspace?.sites[0]?.timezone ?? "Asia/Kolkata";
  const today = dayInZone(new Date(), timezone);
  const [day, setDay] = useState(today);
  const listFn = useServerFn(listFaceLog);
  const log = useQuery({
    queryKey: ["face-log", auth.org, day],
    queryFn: () => listFn({ data: { day } }),
    enabled: !!auth.user,
    refetchInterval: day === today ? 30_000 : false,
  });
  const time = (t: string | null) =>
    t
      ? new Date(t).toLocaleTimeString([], {
          timeZone: timezone,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      : "—";

  function downloadCsv() {
    const rows = [
      ["Date", "Time", "Person", "Arrived or left", "How decided", "Camera"],
      ...(log.data?.passes ?? [])
        .slice()
        .reverse()
        .map((p) => [
          day,
          time(p.at),
          p.person,
          p.label === "in" ? "Arrived" : "Left",
          p.guessed ? "Order of passes" : "Direction of movement",
          p.cameraName,
        ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `arrivals-exits-${day}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const data = log.data;
  return (
    <>
      <PageHeading
        title="Arrivals & exits"
        subtitle={
          data?.cameras.length
            ? `Known people recognised by face at ${data.cameras.map((c) => c.name).join(", ")} · times in ${timezone}`
            : "Known people recognised by face at the entrance"
        }
      >
        <Button
          size="icon"
          variant="outline"
          title="Previous day"
          onClick={() => setDay(shiftDay(day, -1))}
        >
          <ChevronLeft />
        </Button>
        <input
          type="date"
          className="h-9 rounded border border-border bg-transparent px-2 text-xs"
          value={day}
          max={today}
          onChange={(e) => e.target.value && setDay(e.target.value)}
        />
        <Button
          size="icon"
          variant="outline"
          title="Next day"
          disabled={day >= today}
          onClick={() => setDay(shiftDay(day, 1))}
        >
          <ChevronRight />
        </Button>
        <Button variant="outline" disabled={!data?.passes.length} onClick={downloadCsv}>
          <Download /> CSV
        </Button>
      </PageHeading>

      {log.isError && (
        <div className="panel p-6 text-sm text-destructive">
          {log.error instanceof Error ? log.error.message : "The log could not be loaded"}
        </div>
      )}
      {data && !data.cameras.length && (
        <div className="panel p-6 text-sm text-muted-foreground">
          No camera has an <strong>Arrivals and exits (face log)</strong> rule yet. Assign one to
          the entrance camera in Detection Studio, then add a photo of each person in the camera's
          Configure sheet under{" "}
          <Link to="/sites-cameras" className="underline">
            Sites & Cameras
          </Link>
          .
        </div>
      )}
      {data && data.cameras.length > 0 && !data.ruleActive && (
        <div className="panel mb-5 p-4 text-xs text-warning">
          The Arrivals and exits rule is switched off, so nothing new is being logged.
        </div>
      )}

      {data && data.cameras.length > 0 && (
        <>
          <div className="mb-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {data.people.map((p) => (
              <div key={p.person} className="panel p-5">
                <div className="flex items-center justify-between">
                  <p className="text-base">{p.person}</p>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] ${p.inside ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"}`}
                  >
                    {p.inside ? "In" : "Left"}
                  </span>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
                  <dt className="text-muted-foreground">First arrived</dt>
                  <dd>{time(p.firstIn)}</dd>
                  <dt className="text-muted-foreground">Last left</dt>
                  <dd>{time(p.lastOut)}</dd>
                  <dt className="text-muted-foreground">Passes</dt>
                  <dd>{p.passes}</dd>
                </dl>
              </div>
            ))}
            {!data.people.length && (
              <p className="text-sm text-muted-foreground">Nobody recognised on this day yet.</p>
            )}
          </div>

          {data.passes.length > 0 && (
            <div className="panel overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border text-muted-foreground">
                  <tr>
                    <th className="p-3 font-normal">Time</th>
                    <th className="p-3 font-normal">Person</th>
                    <th className="p-3 font-normal">Event</th>
                    <th className="p-3 font-normal">Camera</th>
                    <th className="p-3 font-normal">Picture</th>
                  </tr>
                </thead>
                <tbody>
                  {data.passes.map((p) => (
                    <tr key={p.id} className="border-b border-border last:border-0">
                      <td className="p-3 tabular-nums">{time(p.at)}</td>
                      <td className="p-3">{p.person}</td>
                      <td className="p-3">
                        <span className="inline-flex items-center gap-1.5">
                          {p.label === "in" ? (
                            <LogIn className="size-3.5 text-primary" />
                          ) : (
                            <LogOut className="size-3.5 text-accent-gold" />
                          )}
                          {p.label === "in" ? "Arrived" : "Left"}
                        </span>
                        {p.guessed && (
                          <span
                            className="ml-2 text-[10px] text-muted-foreground"
                            title="Direction not seen: passes alternate arrived / left through the day"
                          >
                            by order
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-muted-foreground">{p.cameraName}</td>
                      <td className="p-3">
                        {p.snapshotUrl ? (
                          <a href={p.snapshotUrl} target="_blank" rel="noreferrer">
                            <img
                              src={p.snapshotUrl}
                              alt={`${p.person} at ${time(p.at)}`}
                              className="h-12 w-20 rounded object-cover"
                            />
                          </a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {log.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
    </>
  );
}
