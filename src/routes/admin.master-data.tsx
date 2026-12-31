import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { PageHeading, useWorkspace } from "@/components/vision/shared";
import { useGoalsUpdate } from "@/components/vision/use-goals";
import { GOAL_GROUPS, enabledGoals, setGoalsEnabled } from "@/lib/vision/goals";
import { enabledSee, seeGroups, setSeeEnabled } from "@/lib/vision/see-options";

export const Route = createFileRoute("/admin/master-data")({
  head: () => ({
    meta: [
      { title: "Master data · Quickapp Vision" },
      { name: "description", content: "Choose the options your detections can use." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MasterData,
});

const LISTS = [
  { id: "goals", label: "Goals" },
  { id: "see", label: "What to see" },
] as const;

function MasterData() {
  const { data, error } = useWorkspace(),
    { update, saving } = useGoalsUpdate(),
    [list, setList] = useState<(typeof LISTS)[number]["id"]>("goals"),
    [search, setSearch] = useState("");
  if (!data)
    return error ? (
      <p className="text-sm text-destructive">{error.message}</p>
    ) : (
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    );
  const blocks = data.primitives,
    goals = list === "goals",
    all = goals ? GOAL_GROUPS : seeGroups(blocks),
    total = all.reduce((n, g) => n + g.items.length, 0),
    on = new Set(
      goals
        ? enabledGoals(data.priorities)
        : enabledSee(data.priorities, blocks).map((option) => option.id),
    );
  const used = (id: string) =>
    data.detections.filter((d) => (goals ? d.goal : d.primitive) === id).length;
  const words = search.trim().toLowerCase();
  const groups = all
    .map((g) => ({
      ...g,
      items: g.name.toLowerCase().includes(words)
        ? g.items
        : g.items.filter((item) => item.label.toLowerCase().includes(words)),
    }))
    .filter((g) => g.items.length);

  async function toggle(ids: string[], enable: boolean, name: string) {
    if (
      !(await update((saved) =>
        goals ? setGoalsEnabled(saved, ids, enable) : setSeeEnabled(saved, blocks, ids, enable),
      ))
    )
      return;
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
        subtitle={"Only switched-on options appear when you configure a detection."}
      >
        <input
          type="search"
          aria-label="Search options"
          placeholder="Search options or industries"
          className="w-60"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </PageHeading>
      <div
        role="group"
        aria-label="Master data list"
        className="mb-5 flex flex-wrap items-center gap-2"
      >
        {LISTS.map((l) => (
          <Button
            key={l.id}
            size="sm"
            variant={list === l.id ? "default" : "outline"}
            aria-pressed={list === l.id}
            onClick={() => setList(l.id)}
          >
            <span className="text-xs">{l.label}</span>
          </Button>
        ))}
        <span className="ml-2 text-xs text-muted-foreground">
          {on.size} of {total} switched on
        </span>
      </div>
      <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
        {groups.map((g) => {
          const ids = g.items.map((item) => item.id),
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
                  aria-label={`Switch all ${g.name} options ${allOn ? "off" : "on"}`}
                  onClick={() => toggle(ids, !allOn, g.name)}
                >
                  <span className="text-xs">{allOn ? "All off" : "All on"}</span>
                </Button>
              </div>
              {g.items.map((item) => (
                <div
                  key={item.id}
                  className="flex min-h-11 items-center gap-3 border-b border-border py-2 last:border-0"
                >
                  <span className="flex-1 text-xs">{item.label}</span>
                  {used(item.id) > 0 && (
                    <span className="text-[10px] text-muted-foreground">
                      Used by {used(item.id)}
                    </span>
                  )}
                  <Switch
                    aria-label={item.label}
                    checked={on.has(item.id)}
                    disabled={saving}
                    onCheckedChange={(enable) => toggle([item.id], enable, item.label)}
                  />
                </div>
              ))}
            </section>
          );
        })}
      </div>
      {!groups.length && (
        <p className="text-sm text-muted-foreground">No option or industry matches your search.</p>
      )}
    </>
  );
}
