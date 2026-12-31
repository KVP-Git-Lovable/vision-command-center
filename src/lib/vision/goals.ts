import type { Json } from "@/integrations/supabase/types";

// Every goal a detection can have, grouped by industry. Admins switch goals on or off under
// Admin > Master data; Detection Studio offers only the ones that are on.
type Goal = { id: string; label: string };
export type GoalGroup = { id: string; name: string; goals: Goal[] };

/** Goals of an industry; the industry prefix keeps ids unique across the list. */
const group = (id: string, name: string, goals: Record<string, string>): GoalGroup => ({
  id,
  name,
  goals: Object.entries(goals).map(([key, label]) => ({ id: `${id}_${key}`, label })),
});

export const DEFAULT_GOALS = [
  "safety",
  "security",
  "operations",
  "compliance",
  "customer_experience",
];

export const GOAL_GROUPS: GoalGroup[] = [
  {
    id: "general",
    name: "All industries",
    goals: [
      { id: "safety", label: "Safety" },
      { id: "security", label: "Security" },
      { id: "operations", label: "Operations" },
      { id: "compliance", label: "Compliance" },
      { id: "customer_experience", label: "Customer experience" },
    ],
  },
  group("office", "Corporate offices", {
    attendance: "Attendance",
    visitors: "Visitor management",
    productivity: "Workplace productivity",
    after_hours: "After-hours access",
    assets: "IT and asset protection",
  }),
  group("manufacturing", "Manufacturing", {
    ppe: "PPE and worker protection",
    machine_safety: "Machine safety",
    quality: "Quality control",
    line_efficiency: "Production line efficiency",
    housekeeping: "Housekeeping",
  }),
  group("automotive", "Automotive", {
    assembly: "Assembly line safety",
    workshop: "Workshop discipline",
    vehicle_movement: "Vehicle movement",
    showroom: "Showroom experience",
    parts: "Parts and tools security",
  }),
  group("construction", "Construction", {
    site_safety: "Site safety",
    height: "Work at height",
    equipment: "Heavy equipment safety",
    materials: "Material theft prevention",
    progress: "Work progress",
  }),
  group("logistics", "Logistics and warehousing", {
    dock: "Loading dock operations",
    forklift: "Forklift safety",
    inventory: "Inventory protection",
    dispatch: "Dispatch and turnaround",
    fleet: "Fleet and yard management",
  }),
  group("retail", "Retail", {
    loss: "Loss prevention",
    queue: "Queue management",
    shelf: "Shelf and stock availability",
    footfall: "Footfall insights",
    service: "Staff service quality",
  }),
  group("hospitality", "Hotels and hospitality", {
    guest: "Guest experience",
    guest_safety: "Guest safety",
    housekeeping: "Housekeeping standards",
    front_desk: "Front desk service",
    pool: "Pool and facility safety",
  }),
  group("food", "Restaurants and food service", {
    hygiene: "Food safety and hygiene",
    kitchen: "Kitchen safety",
    service_speed: "Service speed",
    cash: "Cash counter security",
    dining: "Dining area cleanliness",
  }),
  group("healthcare", "Healthcare", {
    patient: "Patient safety",
    infection: "Infection control",
    restricted: "Restricted area access",
    staff_response: "Staff response",
    pharmacy: "Pharmacy and medicine security",
  }),
  group("education", "Education", {
    student: "Student safety",
    campus: "Campus security",
    discipline: "Discipline and conduct",
    exam: "Exam monitoring",
    transport: "Drop-off and transport safety",
  }),
  group("banking", "Banking and finance", {
    fraud: "Fraud and theft prevention",
    atm: "ATM security",
    vault: "Vault and cash handling",
    branch: "Branch service",
    regulatory: "Regulatory compliance",
  }),
  group("energy", "Energy and utilities", {
    hazard: "Fire and hazard prevention",
    perimeter: "Perimeter protection",
    equipment: "Equipment condition",
    permit: "Permit-to-work compliance",
    environment: "Environmental compliance",
  }),
  group("residential", "Residential communities", {
    gate: "Gate and visitor control",
    resident: "Resident safety",
    parking: "Parking management",
    common: "Common area upkeep",
    child: "Children's play area safety",
  }),
  group("public", "Public spaces and transport", {
    crowd: "Crowd management",
    traffic: "Traffic flow",
    public_safety: "Public safety",
    vandalism: "Vandalism prevention",
    cleanliness: "Cleanliness",
  }),
];

const ALL = GOAL_GROUPS.flatMap((g) => g.goals);
const LABELS = new Map(ALL.map((g) => [g.id, g.label]));
export const GOAL_IDS = ALL.map((g) => g.id);

export const goalLabel = (id: string) => LABELS.get(id) ?? id.replaceAll("_", " ");

// The workspace's priority_profiles.goals holds each goal's weight, by goal id. The same object
// keeps the list of switched-on goals under this key, which no goal id can clash with.
const ENABLED_KEY = "_enabled";
type Profile = { [key: string]: Json | undefined };
const asProfile = (value: Json | undefined): Profile =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};

export const goalWeight = (value: Json | undefined, id: string) =>
  Number(asProfile(value)[id] ?? 1) || 1;

/** Switched-on goals, highest priority first. Until an admin chooses, the original five. */
export function enabledGoals(value: Json | undefined): string[] {
  const saved = asProfile(value)[ENABLED_KEY];
  const ids = Array.isArray(saved)
    ? [...new Set(saved.filter((id): id is string => typeof id === "string" && LABELS.has(id)))]
    : [];
  // The sort is stable, so goals with the same weight keep their saved order.
  return (ids.length ? ids : [...DEFAULT_GOALS]).sort(
    (a, b) => goalWeight(value, b) - goalWeight(value, a),
  );
}

/** Switches goals on or off. Weights stay, so detections already using a goal score the same. */
export function setGoalsEnabled(value: Json | undefined, ids: string[], on: boolean) {
  const current = enabledGoals(value);
  const next = on
    ? [...current, ...ids.filter((id) => !current.includes(id))]
    : current.filter((id) => !ids.includes(id));
  if (!next.length) throw new Error("Keep at least one goal switched on");
  return { ...asProfile(value), [ENABLED_KEY]: next };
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
