import type { Json } from "@/integrations/supabase/types";
import { group, readEnabled, setEnabled, type MasterGroup } from "./goals";

// "What to see" choices beyond the building blocks stored in the database. The AI is told the
// label, so each one names something visible in a picture; none may ask who a person is.
export const SEE_GROUPS: MasterGroup[] = [
  group("see_office", "Corporate offices", {
    phone: "Person using a mobile phone",
    sleeping: "Person sleeping or head down",
    empty_desk: "Unattended desk or reception",
    door_open: "Door left open",
    lights_on: "Lights or screens left on",
  }),
  group("see_manufacturing", "Manufacturing", {
    guard_open: "Machine guard open or missing",
    near_machine: "Person too close to a machine",
    spill: "Oil or liquid spill on the floor",
    line_stopped: "Production line stopped",
    blocked_aisle: "Blocked aisle or exit",
  }),
  group("see_automotive", "Automotive", {
    under_vehicle: "Person under a raised vehicle",
    bay_occupied: "Service bay occupied or empty",
    tools_floor: "Tools or parts left on the floor",
    vehicle_damage: "Visible vehicle damage",
    no_gloves: "Missing gloves or eye protection",
  }),
  group("see_construction", "Construction", {
    no_harness: "Person at height without a harness",
    scaffold: "Unsafe scaffolding or ladder",
    under_load: "Person under a lifted load",
    open_edge: "Open edge or pit without a barrier",
    machinery: "Heavy machinery near people",
  }),
  group("see_logistics", "Logistics and warehousing", {
    forklift: "Forklift near people",
    pallet: "Unstable or fallen pallets",
    dock_door: "Loading dock door open",
    truck: "Truck at the loading dock",
    damaged_box: "Damaged or dropped package",
  }),
  group("see_retail", "Retail", {
    empty_shelf: "Empty or low-stock shelf",
    concealment: "Item being hidden in a bag or clothes",
    counter_empty: "Billing counter without staff",
    waiting: "Customer waiting for help",
    fallen_stock: "Products fallen on the floor",
  }),
  group("see_hospitality", "Hotels and hospitality", {
    luggage: "Unattended luggage",
    lobby_queue: "Guests waiting at the front desk",
    pool: "Person in the pool area",
    trolley: "Tray or trolley left in a corridor",
    unclean: "Untidy lobby or common area",
  }),
  group("see_food", "Restaurants and food service", {
    hairnet: "Missing hairnet, cap or gloves",
    dirty_table: "Uncleared or dirty table",
    pest: "Rodent or insect",
    stove: "Unattended stove or open flame",
    food_open: "Uncovered food",
  }),
  group("see_healthcare", "Healthcare", {
    patient_fall: "Person fallen or on the floor",
    bed_exit: "Patient leaving the bed",
    mask: "Missing mask, gown or gloves",
    corridor: "Bed or equipment blocking a corridor",
    wheelchair: "Unattended wheelchair or stretcher",
  }),
  group("see_education", "Education", {
    fight: "Fight or physical aggression",
    running: "Running or crowding on stairs",
    class_empty: "Classroom without a teacher",
    exam_paper: "Notes or phone used in an exam",
    climbing: "Person climbing a wall or fence",
  }),
  group("see_banking", "Banking and finance", {
    helmet: "Face covered by a helmet or mask",
    atm_device: "Object attached to or tampering with an ATM",
    cash_visible: "Cash left unattended",
    weapon: "Weapon visible",
    loitering: "Person loitering near an ATM or vault",
  }),
  group("see_energy", "Energy and utilities", {
    leak: "Liquid, gas or steam leak",
    sparks: "Sparks or electrical arcing",
    fence: "Fence damaged or gate open",
    corrosion: "Rust or visible equipment damage",
    vegetation: "Plants growing near equipment",
  }),
  group("see_residential", "Residential communities", {
    gate_open: "Gate left open",
    parcel: "Parcel left at a door or gate",
    wrong_parking: "Vehicle parked in the wrong place",
    child_alone: "Child alone near a road or pool",
    animal: "Stray animal",
  }),
  group("see_public", "Public spaces and transport", {
    platform_edge: "Person too close to a platform edge",
    wrong_way: "Vehicle going the wrong way",
    graffiti: "Graffiti or property damage",
    litter: "Overflowing bin or litter",
    waterlogging: "Waterlogging or flooding",
  }),
];

const LABELS = new Map(SEE_GROUPS.flatMap((g) => g.items).map((o) => [o.id, o.label]));

/** The label of a choice from this list; undefined for the database's own building blocks. */
export const seeLabel = (id: string) => LABELS.get(id);

const ENABLED_KEY = "_enabled_see";
type Block = { id: string; name: string };

/** Every choice: the database's building blocks first, then the industries. */
export const seeGroups = (blocks: Block[]): MasterGroup[] => [
  {
    id: "general",
    name: "All industries",
    items: blocks.map((b) => ({ id: b.id, label: b.name })),
  },
  ...SEE_GROUPS,
];

/** Switched-on choices in list order. Until an admin chooses, the building blocks. */
export function enabledSee(value: Json | undefined, blocks: Block[]) {
  const all = seeGroups(blocks).flatMap((g) => g.items);
  const on = readEnabled(value, ENABLED_KEY).filter((id) => all.some((o) => o.id === id));
  return on.length ? all.filter((o) => on.includes(o.id)) : all.slice(0, blocks.length);
}

export const setSeeEnabled = (
  value: Json | undefined,
  blocks: Block[],
  ids: string[],
  on: boolean,
) =>
  setEnabled(
    value,
    ENABLED_KEY,
    enabledSee(value, blocks).map((o) => o.id),
    ids,
    on,
  );
