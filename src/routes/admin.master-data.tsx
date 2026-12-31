import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { PageHeading, useWorkspace } from "@/components/vision/shared";
import { useGoalsUpdate } from "@/components/vision/use-goals";
import { GOALS, enabledGoals, setGoalsEnabled, type MasterItem } from "@/lib/vision/goals";
import {
  SEE_GROUPS,
  enabledSee,
  setIndustry,
  setSeeEnabled,
  workspaceIndustry,
} from "@/lib/vision/see-options";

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

function MasterData() {
  const { data, error } = useWorkspace(),
    { update, saving } = useGoalsUpdate();
  if (!data)
    return error ? (
      <p className="text-sm text-destructive">{error.message}</p>
    ) : (
      <Loader2 className="size-5 animate-spin text-muted-foreground" />
    );
  const blocks = data.primitives,
    industry = workspaceIndustry(data.priorities),
    goalsOn = enabledGoals(data.priorities),
    seeOn = enabledSee(data.priorities, blocks).map((option) => option.id);

  function toggled(name: string, on: boolean, using: number) {
    toast.success(
      `${name} switched ${on ? "on" : "off"}`,
      !on && using
        ? {
            description: `${using} existing ${using === 1 ? "detection keeps" : "detections keep"} running with it.`,
          }
        : undefined,
    );
  }
  const goalUse = (id: string) => data.detections.filter((d) => d.goal === id).length,
    seeUse = (id: string) => data.detections.filter((d) => d.primitive === id).length;
  async function toggleGoal(item: MasterItem, on: boolean) {
    if (await update((saved) => setGoalsEnabled(saved, [item.id], on)))
      toggled(item.label, on, goalUse(item.id));
  }
  async function toggleSee(item: MasterItem, on: boolean) {
    if (await update((saved) => setSeeEnabled(saved, blocks, [item.id], on)))
      toggled(item.label, on, seeUse(item.id));
  }

  return (
    <>
      <PageHeading
        title="Master data"
        subtitle="Only switched-on options appear when you configure a detection."
      />
      <section className="panel mb-5 flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h2 className="text-sm">Your industry</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Adds what cameras usually look for in your kind of business.
          </p>
        </div>
        <select
          aria-label="Your industry"
          className="w-full sm:w-72"
          value={industry?.id ?? ""}
          disabled={saving}
          onChange={async (e) => {
            const next = SEE_GROUPS.find((g) => g.id === e.target.value);
            if (next && (await update((saved) => setIndustry(saved, blocks, next.id))))
              toast.success(`${next.name} options added`);
          }}
        >
          <option value="" disabled>
            Choose your industry
          </option>
          {SEE_GROUPS.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </section>
      <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
        <OptionList
          title="Goals"
          hint="How serious an incident is"
          items={GOALS}
          on={goalsOn}
          used={goalUse}
          disabled={saving}
          onToggle={toggleGoal}
        />
        <OptionList
          title="What to see · General"
          hint="Useful in every business"
          items={blocks.map((b) => ({ id: b.id, label: b.name }))}
          on={seeOn}
          used={seeUse}
          disabled={saving}
          onToggle={toggleSee}
        />
        {industry && (
          <OptionList
            title={`What to see · ${industry.name}`}
            hint="Added for your industry"
            items={industry.items}
            on={seeOn}
            used={seeUse}
            disabled={saving}
            onToggle={toggleSee}
          />
        )}
      </div>
    </>
  );
}

function OptionList({
  title,
  hint,
  items,
  on,
  used,
  disabled,
  onToggle,
}: {
  title: string;
  hint: string;
  items: MasterItem[];
  on: string[];
  used: (id: string) => number;
  disabled: boolean;
  onToggle: (item: MasterItem, on: boolean) => void;
}) {
  return (
    <section className="panel p-5">
      <h2 className="text-sm">{title}</h2>
      <p className="mb-2 mt-1 text-xs text-muted-foreground">{hint}</p>
      {items.map((item) => (
        <div
          key={item.id}
          className="flex min-h-11 items-center gap-3 border-b border-border py-2 last:border-0"
        >
          <span className="flex-1 text-xs">{item.label}</span>
          {used(item.id) > 0 && (
            <span className="text-[10px] text-muted-foreground">Used by {used(item.id)}</span>
          )}
          <Switch
            aria-label={item.label}
            checked={on.includes(item.id)}
            disabled={disabled}
            onCheckedChange={(next) => onToggle(item, next)}
          />
        </div>
      ))}
    </section>
  );
}
