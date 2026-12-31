import type { Json } from "@/integrations/supabase/types";

export type MasterItem = { id: string; label: string };

// A goal sets how serious an incident is, not what the AI looks for. Admins switch goals on or
// off under Admin > Master data; Detection Studio offers only the ones that are on.
export const GOALS: MasterItem[] = [
  { id: "safety", label: "Safety" },
  { id: "security", label: "Security" },
  { id: "operations", label: "Operations" },
  { id: "compliance", label: "Compliance" },
  { id: "customer_experience", label: "Customer experience" },
];
export const GOAL_IDS = GOALS.map((g) => g.id);
const LABELS = new Map(GOALS.map((g) => [g.id, g.label]));

export const goalLabel = (id: string) => LABELS.get(id) ?? id.replaceAll("_", " ");

// The workspace's priority_profiles.goals holds each goal's weight, by goal id. The same object
// keeps the list of switched-on goals under this key, which no goal id can clash with.
const ENABLED_KEY = "_enabled";
type Profile = { [key: string]: Json | undefined };
export const asProfile = (value: Json | undefined): Profile =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};

export const goalWeight = (value: Json | undefined, id: string) =>
  Number(asProfile(value)[id] ?? 1) || 1;

/** The ids saved as switched on under a key; empty until an admin chooses. */
export function readEnabled(value: Json | undefined, key: string): string[] {
  const saved = asProfile(value)[key];
  return Array.isArray(saved)
    ? [...new Set(saved.filter((id): id is string => typeof id === "string"))]
    : [];
}

/** Adds ids to, or takes them out of, the switched-on list. Everything else stays as saved. */
export function setEnabled(
  value: Json | undefined,
  key: string,
  current: string[],
  ids: string[],
  on: boolean,
) {
  const next = on
    ? [...current, ...ids.filter((id) => !current.includes(id))]
    : current.filter((id) => !ids.includes(id));
  if (!next.length) throw new Error("Keep at least one option switched on");
  return { ...asProfile(value), [key]: next };
}

/** Switched-on goals, highest priority first. Until an admin chooses, all five. */
export function enabledGoals(value: Json | undefined): string[] {
  const ids = readEnabled(value, ENABLED_KEY).filter((id) => LABELS.has(id));
  // The sort is stable, so goals with the same weight keep their saved order.
  return (ids.length ? ids : [...GOAL_IDS]).sort(
    (a, b) => goalWeight(value, b) - goalWeight(value, a),
  );
}

/** Switches goals on or off. Weights stay, so detections already using a goal score the same. */
export function setGoalsEnabled(value: Json | undefined, ids: string[], on: boolean) {
  return setEnabled(value, ENABLED_KEY, enabledGoals(value), ids, on);
}

/** Swaps a goal with the one above (-1) or below (1) it, weights included. */
export function moveGoal(value: Json | undefined, id: string, direction: -1 | 1) {
  const order = enabledGoals(value),
    index = order.indexOf(id),
    other = order[index + direction];
  if (index < 0 || !other) return null;
  order[index] = other;
  order[index + direction] = id;
  return {
    ...asProfile(value),
    [id]: goalWeight(value, other),
    [other]: goalWeight(value, id),
    [ENABLED_KEY]: order,
  };
}
