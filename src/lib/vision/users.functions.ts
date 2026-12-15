import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { DbRole } from "./roles";
import type { Json } from "@/integrations/supabase/types";

// User management for workspace admins. Accounts are created with the service role, so every
// handler first checks that the caller is an admin of the workspace it changes.

const roleSchema = z.enum(["admin", "safety_lead", "operator", "site_manager", "viewer"]);
const memberInput = z
  .object({ role: roleSchema, siteId: z.uuid().nullish() })
  .refine((v) => v.role !== "site_manager" || !!v.siteId, {
    message: "Choose a site for a site manager",
  });

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** The workspace the caller administers; throws for anyone who isn't an admin. */
async function adminOrg(userId: string) {
  const db = await admin();
  const { data, error } = await db
    .from("user_roles")
    .select("organization_id")
    .eq("user_id", userId)
    .eq("role", "admin")
    .limit(1);
  if (error) throw new Error(error.message);
  const org = data?.[0]?.organization_id;
  if (!org) throw new Error("Only workspace admins can manage users");
  return { db, org };
}

async function checkSite(
  db: Awaited<ReturnType<typeof admin>>,
  org: string,
  siteId?: string | null,
) {
  if (!siteId) return;
  const { data } = await db
    .from("sites")
    .select("id")
    .eq("id", siteId)
    .eq("organization_id", org)
    .maybeSingle();
  if (!data) throw new Error("That site isn't in this workspace");
}

async function findUserByEmail(db: Awaited<ReturnType<typeof admin>>, email: string) {
  const wanted = email.trim().toLowerCase();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    const hit = data.users.find((u) => u.email?.toLowerCase() === wanted);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function adminCount(db: Awaited<ReturnType<typeof admin>>, org: string) {
  const { count } = await db
    .from("user_roles")
    .select("user_id", { count: "exact", head: true })
    .eq("organization_id", org)
    .eq("role", "admin");
  return count ?? 0;
}

async function isOnlyAdmin(db: Awaited<ReturnType<typeof admin>>, org: string, userId: string) {
  const { data } = await db
    .from("user_roles")
    .select("role")
    .eq("organization_id", org)
    .eq("user_id", userId)
    .eq("role", "admin")
    .limit(1);
  return !!data?.length && (await adminCount(db, org)) <= 1;
}

/** Replaces the user's role in this workspace with one role (and site, for site managers). */
async function setRole(
  db: Awaited<ReturnType<typeof admin>>,
  org: string,
  userId: string,
  role: string,
  siteId?: string | null,
) {
  const { data: before } = await db
    .from("user_roles")
    .select("role,site_id")
    .eq("organization_id", org)
    .eq("user_id", userId);
  const del = await db.from("user_roles").delete().eq("organization_id", org).eq("user_id", userId);
  if (del.error) throw new Error(del.error.message);
  const ins = await db.from("user_roles").insert({
    user_id: userId,
    organization_id: org,
    role: role as DbRole,
    site_id: role === "site_manager" ? (siteId ?? null) : null,
  });
  if (ins.error) {
    // Put the previous access back so a failed change never locks someone out.
    if (before?.length)
      await db.from("user_roles").insert(
        before.map((r) => ({
          user_id: userId,
          organization_id: org,
          role: r.role,
          site_id: r.site_id,
        })),
      );
    throw new Error(
      /invalid input value for enum/i.test(ins.error.message)
        ? "The Viewer role isn't set up in the database yet"
        : ins.error.message,
    );
  }
}

async function audit(
  db: Awaited<ReturnType<typeof admin>>,
  org: string,
  actor: string,
  entity: string,
  action: string,
  detail: { [key: string]: Json },
) {
  await db
    .from("audit_log")
    .insert({ organization_id: org, user_id: actor, entity_id: entity, action, detail })
    .then(({ error }) => error && console.warn("[users] audit not written:", error.message));
}

export const listUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { db, org } = await adminOrg(context.userId);
    const [{ data: roles, error }, { data: sites }] = await Promise.all([
      db.from("user_roles").select("user_id,role,site_id").eq("organization_id", org).limit(500),
      db.from("sites").select("id,name").eq("organization_id", org).order("name").limit(100),
    ]);
    if (error) throw new Error(error.message);
    const ids = [...new Set((roles ?? []).map((r) => r.user_id))];
    const [{ data: profiles }, users] = await Promise.all([
      ids.length
        ? db.from("profiles").select("id,display_name").in("id", ids)
        : Promise.resolve({ data: [] as { id: string; display_name: string }[] }),
      Promise.all(ids.map((id) => db.auth.admin.getUserById(id))),
    ]);
    const members = ids.map((id, i) => {
      const user = users[i]?.data.user,
        mine = (roles ?? []).filter((r) => r.user_id === id),
        main = mine.find((r) => r.role === "admin") ?? mine[0];
      return {
        userId: id,
        email: user?.email ?? "",
        name: profiles?.find((p) => p.id === id)?.display_name ?? "",
        role: main?.role as string,
        siteId: main?.site_id ?? null,
        lastSignInAt: user?.last_sign_in_at ?? null,
        google: !!user?.identities?.some((x) => x.provider === "google"),
        isYou: id === context.userId,
      };
    });
    members.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
    return { members, sites: sites ?? [] };
  });

export const addUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z
      .object({
        email: z.email(),
        name: z.string().trim().max(80).default(""),
        password: z.string().min(8).max(72).nullish(),
      })
      .and(memberInput),
  )
  .handler(async ({ data, context }) => {
    const { db, org } = await adminOrg(context.userId);
    await checkSite(db, org, data.siteId);
    let user = await findUserByEmail(db, data.email);
    if (user) {
      const { data: existing } = await db
        .from("user_roles")
        .select("organization_id")
        .eq("user_id", user.id)
        .limit(10);
      if (existing?.some((r) => r.organization_id === org))
        throw new Error("This person is already a user. Change their role in the list instead.");
      if (existing?.length) throw new Error("This email already belongs to another workspace");
      if (data.password) {
        const { error } = await db.auth.admin.updateUserById(user.id, { password: data.password });
        if (error) throw new Error(error.message);
      }
    } else {
      const created = await db.auth.admin.createUser({
        email: data.email.trim(),
        ...(data.password ? { password: data.password } : {}),
        email_confirm: true,
        user_metadata: { full_name: data.name },
      });
      if (created.error || !created.data.user)
        throw new Error(created.error?.message ?? "Could not create the account");
      user = created.data.user;
    }
    if (data.name) await db.from("profiles").update({ display_name: data.name }).eq("id", user.id);
    await setRole(db, org, user.id, data.role, data.siteId);
    await audit(db, org, context.userId, user.id, "user_added", { role: data.role });
    return { userId: user.id };
  });

export const updateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.uuid() }).and(memberInput))
  .handler(async ({ data, context }) => {
    const { db, org } = await adminOrg(context.userId);
    await checkSite(db, org, data.siteId);
    const { data: member } = await db
      .from("user_roles")
      .select("role")
      .eq("organization_id", org)
      .eq("user_id", data.userId)
      .limit(1);
    if (!member?.length) throw new Error("That person isn't in this workspace");
    if (data.role !== "admin" && (await isOnlyAdmin(db, org, data.userId)))
      throw new Error("The workspace needs at least one admin");
    await setRole(db, org, data.userId, data.role, data.siteId);
    await audit(db, org, context.userId, data.userId, "user_role_changed", { role: data.role });
    return { ok: true };
  });

export const setUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.uuid(), password: z.string().min(8).max(72) }))
  .handler(async ({ data, context }) => {
    const { db, org } = await adminOrg(context.userId);
    const { data: member } = await db
      .from("user_roles")
      .select("role")
      .eq("organization_id", org)
      .eq("user_id", data.userId)
      .limit(1);
    if (!member?.length) throw new Error("That person isn't in this workspace");
    const { error } = await db.auth.admin.updateUserById(data.userId, { password: data.password });
    if (error) throw new Error(error.message);
    await audit(db, org, context.userId, data.userId, "user_password_set", {});
    return { ok: true };
  });

export const removeUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.uuid() }))
  .handler(async ({ data, context }) => {
    const { db, org } = await adminOrg(context.userId);
    if (data.userId === context.userId) throw new Error("You can't remove yourself");
    if (await isOnlyAdmin(db, org, data.userId))
      throw new Error("The workspace needs at least one admin");
    const { error } = await db
      .from("user_roles")
      .delete()
      .eq("organization_id", org)
      .eq("user_id", data.userId);
    if (error) throw new Error(error.message);
    // Sign them out everywhere so access ends now, not when their session expires.
    await db.auth.admin.signOut?.(data.userId).catch(() => undefined);
    await audit(db, org, context.userId, data.userId, "user_removed", {});
    return { ok: true };
  });
