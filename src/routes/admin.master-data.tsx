import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { PageHeading, useWorkspace } from "@/components/vision/shared";
import { useGoalsUpdate } from "@/components/vision/use-goals";
import {
  GOAL_GROUPS,
  GOAL_IDS,
  enabledGoals,
  goalLabel,
  setGoalsEnabled,
} from "@/lib/vision/goals";

export const Route = createFileRoute("/admin/master-data")({
  head: () => ({
    meta: [
      { title: "Master data · Quickapp Vision" },
      { name: "description", content: "Choose the goals your detections can use." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MasterData,
});

function MasterData() {
  const { data, error } = useWorkspace(),
    { update, saving } = useGoalsUpdate(),
    [search, setSearch] = useState("");
  if (!data)
    return error ? (
      <p className="text-sm text-destructive">{error.message}</p>
    ) : (
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    );
  const on = new Set(enabledGoals(data.priorities));
  const used = (id: string) => data.detections.filter((d) => d.goal === id).length;
  const words = search.trim().toLowerCase();
  const groups = GOAL_GROUPS.map((g) => ({
    ...g,
    goals: g.name.toLowerCase().includes(words)
      ? g.goals
      : g.goals.filter((goal) => goal.label.toLowerCase().includes(words)),
  })).filter((g) => g.goals.length);

  async function toggle(ids: string[], enable: boolean, name: string) {
    if (!(await update((goals) => setGoalsEnabled(goals, ids, enable)))) return;
    const using = enable ? 0 : ids.reduce((n, id) => n + used(id), 0);
    toast.success(
      `${name} switched ${enable ? "on" : "off"}`,
      using
        ? {
            description: `${using} existing ${using === 1 ? "detection keeps" : "detections keep"} running with it.`,
          }
        : undefined,
    );
  }

  return (
    <>
      <PageHeading
        title="Master data"
        subtitle={`Goals · ${on.size} of ${GOAL_IDS.length} switched on. Only these appear when you configure a detection.`}
      >
        <input
          type="search"
          aria-label="Search goals"
          placeholder="Search goals or industries"
          className="w-60"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </PageHeading>
      <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
        {groups.map((g) => {
          const ids = g.goals.map((goal) => goal.id),
            count = ids.filter((id) => on.has(id)).length,
            allOn = count === ids.length;
          return (
            <section key={g.id} className="panel p-5">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 className="text-sm">
                  {g.name}
                  <span className="ml-2 whitespace-nowrap text-xs font-normal text-muted-foreground">
                    {count}/{ids.length} on
                  </span>
                </h2>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  aria-label={`Switch all ${g.name} goals ${allOn ? "off" : "on"}`}
                  onClick={() => toggle(ids, !allOn, g.name)}
                >
                  <span className="text-xs">{allOn ? "All off" : "All on"}</span>
                </Button>
              </div>
              {g.goals.map((goal) => (
                <div
                  key={goal.id}
                  className="flex min-h-11 items-center gap-3 border-b border-border py-2 last:border-0"
                >
                  <span className="flex-1 text-xs">{goal.label}</span>
                  {used(goal.id) > 0 && (
                    <span className="text-[10px] text-muted-foreground">
                      Used by {used(goal.id)}
                    </span>
                  )}
                  <Switch
                    aria-label={goal.label}
                    checked={on.has(goal.id)}
                    disabled={saving}
                    onCheckedChange={(enable) => toggle([goal.id], enable, goalLabel(goal.id))}
                  />
                </div>
              ))}
            </section>
          );
        })}
      </div>
      {!groups.length && (
        <p className="text-sm text-muted-foreground">No goal or industry matches your search.</p>
      )}
    </>
  );
}
