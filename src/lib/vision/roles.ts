import type { Database } from "@/integrations/supabase/types";

// "viewer" is added to the database's app_role enum by a Lovable migration; until the generated
// types catch up, the app's own Role type includes it.
export type DbRole = Database["public"]["Enums"]["app_role"];
export type Role = DbRole | "viewer";

export const ROLES: { value: Role; label: string; description: string }[] = [
  {
    value: "admin",
    label: "Admin",
    description: "Everything, including users, cameras and settings",
  },
  {
    value: "safety_lead",
    label: "Safety lead",
    description: "Reviews incidents and manages detection rules",
  },
  { value: "operator", label: "Operator", description: "Watches cameras and reviews incidents" },
  {
    value: "site_manager",
    label: "Site manager",
    description: "Operator for one site only",
  },
  { value: "viewer", label: "Viewer", description: "Watch only: cameras, incidents and reports" },
];

export const roleLabel = (role: string | null | undefined) =>
  ROLES.find((r) => r.value === role)?.label ?? role?.replace("_", " ") ?? "";

/** Roles that may change incidents (verify, escalate, resolve). Viewers only look. */
export const canReview = (role: Role | null | undefined) => !!role && role !== "viewer";
