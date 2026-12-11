import { useQuery } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { DEMO_ORG, type Workspace } from "@/lib/vision/data";
import { useVisionAuth } from "./auth";

function localDay(timezone: string) {
  return new Date().toLocaleDateString("en-CA", { timeZone: timezone });
}

export function summariseUsage(
  rows: { camera_id: string; ai_cost: number; first_looks: number; full_checks: number; held_frames: number; failed_checks: number; frames_received: number }[],
  budget: number,
) {
  const total = rows.reduce(
    (a, r) => ({
      spend: a.spend + Number(r.ai_cost),
      looks: a.looks + r.first_looks,
      full: a.full + r.full_checks,
      held: a.held + r.held_frames,
      failed: a.failed + r.failed_checks,
      frames: a.frames + r.frames_received,
    }),
    { spend: 0, looks: 0, full: 0, held: 0, failed: 0, frames: 0 },
  );
  const share = budget > 0 ? total.spend / budget : 1;
  return { ...total, share, level: share >= 1 ? "reached" : share >= 0.8 ? "warning" : "ok" } as const;
}

export function CostPanel({ data }: { data: Workspace }) {
  const auth = useVisionAuth();
  const enabled = Boolean(auth.user) && auth.org !== DEMO_ORG;
  const usage = useQuery({
    queryKey: ["vision-usage", auth.org],
    enabled,
    refetchInterval: 30_000,
    queryFn: async () => {
      const [org, rows] = await Promise.all([
        supabase.from("organizations").select("daily_ai_budget").eq("id", auth.org).single(),
        supabase
          .from("camera_daily_usage")
          .select("*")
          .eq("organization_id", auth.org)
          .order("usage_day", { ascending: false })
          .limit(200),
      ]);
      if (org.error) throw new Error(org.error.message);
      if (rows.error) throw new Error(rows.error.message);
      return { budget: Number(org.data.daily_ai_budget), rows: rows.data };
    },
  });
  if (!enabled) return null;
  if (usage.isLoading)
    return <section className="panel mb-7 p-5 text-xs text-muted-foreground">Loading today's AI spend…</section>;
  if (usage.error || !usage.data)
    return (
      <section className="panel mb-7 p-5 text-xs text-destructive">
        Today's AI spend could not be loaded. Refresh to try again.
      </section>
    );
  const timezoneBySite = new Map(data.sites.map((s) => [s.id, s.timezone]));
  const today = usage.data.rows.filter(
    (r) => r.usage_day === localDay(timezoneBySite.get(r.site_id) ?? "Asia/Kolkata"),
  );
  const budget = usage.data.budget;
  const total = summariseUsage(today, budget);
  const tone =
    total.level === "reached" ? "bg-destructive" : total.level === "warning" ? "bg-warning" : "bg-success";
  const byCamera = today
    .map((r) => ({ r, name: data.cameras.find((c) => c.id === r.camera_id)?.name ?? "Camera" }))
    .sort((a, b) => Number(b.r.ai_cost) - Number(a.r.ai_cost));
  return (
    <section className="panel mb-7 p-5" aria-label="AI spend today">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Wallet className="size-4" />
            AI spend today
          </p>
          <p className="mt-3 text-3xl font-semibold" data-testid="ai-spend">
            ${total.spend.toFixed(2)}{" "}
            <span className="text-sm font-normal text-muted-foreground">of ${budget.toFixed(2)} daily budget</span>
          </p>
        </div>
        <dl className="grid grid-cols-4 gap-6 text-right text-xs">
          {[
            ["Pictures received", total.frames],
            ["AI checks", total.looks + total.full],
            ["Held for budget", total.held],
            ["Failed checks", total.failed],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-base font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div
        className="mt-4 h-2 rounded bg-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, Math.round(total.share * 100))}
        aria-label="Share of daily AI budget used"
      >
        <div className={`h-full rounded ${tone}`} style={{ width: `${Math.min(100, total.share * 100)}%` }} />
      </div>
      {total.level !== "ok" && (
        <p className={`mt-3 text-xs ${total.level === "reached" ? "text-destructive" : "text-warning"}`}>
          {total.level === "reached"
            ? "Daily budget reached. Cameras stay connected; AI checks resume tomorrow."
            : "More than 80% of today's budget is used."}
        </p>
      )}
      {byCamera.length ? (
        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-2 font-medium">Camera</th>
                <th className="py-2 text-right font-medium">Pictures</th>
                <th className="py-2 text-right font-medium">AI checks</th>
                <th className="py-2 text-right font-medium">Failed</th>
                <th className="py-2 text-right font-medium">Spend</th>
              </tr>
            </thead>
            <tbody>
              {byCamera.map(({ r, name }) => (
                <tr key={r.camera_id} className="border-t">
                  <td className="py-2">{name}</td>
                  <td className="py-2 text-right">{r.frames_received}</td>
                  <td className="py-2 text-right">{r.first_looks + r.full_checks}</td>
                  <td className={`py-2 text-right ${r.failed_checks ? "text-destructive" : ""}`}>{r.failed_checks}</td>
                  <td className="py-2 text-right">${Number(r.ai_cost).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-4 text-xs text-muted-foreground">No camera pictures received yet today.</p>
      )}
    </section>
  );
}
