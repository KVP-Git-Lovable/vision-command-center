import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { KeyRound, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { PageHeading, age } from "@/components/vision/shared";
import { useVisionAuth } from "@/components/vision/auth";
import { ROLES, type Role } from "@/lib/vision/roles";
import {
  addUser,
  listUsers,
  removeUser,
  setUserPassword,
  updateUser,
} from "@/lib/vision/users.functions";

export const Route = createFileRoute("/users")({
  head: () => ({
    meta: [
      { title: "Users · Quickapp Vision" },
      { name: "description", content: "Add people to your workspace and choose their roles." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: UsersPage,
});

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

function UsersPage() {
  const auth = useVisionAuth(),
    qc = useQueryClient(),
    listFn = useServerFn(listUsers),
    updateFn = useServerFn(updateUser),
    removeFn = useServerFn(removeUser),
    passwordFn = useServerFn(setUserPassword),
    query = useQuery({
      queryKey: ["vision-users", auth.org],
      queryFn: () => listFn(),
      enabled: auth.role === "admin",
    }),
    [adding, setAdding] = useState(false),
    [busy, setBusy] = useState("");
  const reload = () => qc.invalidateQueries({ queryKey: ["vision-users", auth.org] });

  if (auth.role !== "admin")
    return (
      <div className="panel p-8 text-sm text-muted-foreground">
        Only workspace admins can manage users.
      </div>
    );

  const sites = query.data?.sites ?? [];
  async function change(userId: string, role: Role, siteId: string | null) {
    if (role === "site_manager" && !siteId) siteId = sites[0]?.id ?? null;
    if (role === "site_manager" && !siteId) {
      toast.error("Add a site first, then make someone its site manager");
      return;
    }
    setBusy(userId);
    try {
      await updateFn({ data: { userId, role, siteId } });
      toast.success("Role updated");
      await reload();
    } catch (e) {
      toast.error(message(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <PageHeading
        title="Users"
        subtitle={`${query.data?.members.length ?? 0} people in ${auth.orgName || "your workspace"}`}
      >
        <Button onClick={() => setAdding(true)}>
          <UserPlus />
          Add user
        </Button>
      </PageHeading>
      <div className="panel overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-[10px] uppercase text-muted-foreground">
            <tr className="border-b border-border">
              <th className="p-4 font-normal">Person</th>
              <th className="p-4 font-normal">Role</th>
              <th className="p-4 font-normal">Site</th>
              <th className="p-4 font-normal">Last sign-in</th>
              <th className="p-4" />
            </tr>
          </thead>
          <tbody>
            {query.isLoading && (
              <tr>
                <td className="p-4 text-muted-foreground" colSpan={5}>
                  Loading…
                </td>
              </tr>
            )}
            {query.error && (
              <tr>
                <td className="p-4 text-destructive" colSpan={5}>
                  {message(query.error)}
                </td>
              </tr>
            )}
            {query.data?.members.map((m) => (
              <tr key={m.userId} className="border-b border-border last:border-0">
                <td className="p-4">
                  <p>
                    {m.name || m.email.split("@")[0]}
                    {m.isYou && <span className="ml-2 text-[10px] text-muted-foreground">you</span>}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{m.email}</p>
                </td>
                <td className="p-4">
                  <select
                    aria-label={`Role for ${m.email}`}
                    className="rounded border border-border bg-background px-2 py-1"
                    value={m.role}
                    disabled={busy === m.userId}
                    onChange={(e) => change(m.userId, e.target.value as Role, m.siteId)}
                  >
                    {ROLES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-4">
                  {m.role === "site_manager" ? (
                    <select
                      aria-label={`Site for ${m.email}`}
                      className="rounded border border-border bg-background px-2 py-1"
                      value={m.siteId ?? ""}
                      disabled={busy === m.userId}
                      onChange={(e) => change(m.userId, "site_manager", e.target.value)}
                    >
                      {sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs text-muted-foreground">All sites</span>
                  )}
                </td>
                <td className="p-4 text-xs text-muted-foreground">
                  {m.lastSignInAt ? age(m.lastSignInAt) : "Never"}
                </td>
                <td className="p-4">
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Set a new password"
                      disabled={busy === m.userId}
                      onClick={async () => {
                        const password = window.prompt(
                          `New password for ${m.email} (at least 8 characters)`,
                        );
                        if (!password) return;
                        setBusy(m.userId);
                        try {
                          await passwordFn({ data: { userId: m.userId, password } });
                          toast.success("Password set. Share it with them privately.");
                        } catch (e) {
                          toast.error(message(e));
                        } finally {
                          setBusy("");
                        }
                      }}
                    >
                      <KeyRound />
                    </Button>
                    {!m.isYou && (
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Remove from workspace"
                        disabled={busy === m.userId}
                        onClick={async () => {
                          if (
                            !window.confirm(`Remove ${m.email}? They will lose access right away.`)
                          )
                            return;
                          setBusy(m.userId);
                          try {
                            await removeFn({ data: { userId: m.userId } });
                            toast.success("User removed");
                            await reload();
                          } catch (e) {
                            toast.error(message(e));
                          } finally {
                            setBusy("");
                          }
                        }}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-6 grid gap-3 text-xs text-muted-foreground md:grid-cols-2 xl:grid-cols-5">
        {ROLES.map((r) => (
          <div key={r.value} className="panel p-4">
            <p className="text-foreground">{r.label}</p>
            <p className="mt-1">{r.description}</p>
          </div>
        ))}
      </div>
      <AddUserSheet
        open={adding}
        sites={sites}
        onClose={() => setAdding(false)}
        onAdded={async () => {
          setAdding(false);
          await reload();
        }}
      />
    </>
  );
}

function AddUserSheet({
  open,
  sites,
  onClose,
  onAdded,
}: {
  open: boolean;
  sites: { id: string; name: string }[];
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const addFn = useServerFn(addUser),
    [email, setEmail] = useState(""),
    [name, setName] = useState(""),
    [role, setRole] = useState<Role>("viewer"),
    [siteId, setSiteId] = useState(""),
    [method, setMethod] = useState<"password" | "google">("password"),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetTitle>Add user</SheetTitle>
        <SheetDescription className="mt-2">
          They can sign in right away. Nobody else can create an account.
        </SheetDescription>
        <form
          className="vision-form mt-8"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await addFn({
                data: {
                  email,
                  name,
                  role,
                  siteId: role === "site_manager" ? siteId : null,
                  password: method === "password" ? password : null,
                },
              });
              toast.success(
                method === "password"
                  ? `${email} added. Share the password with them privately.`
                  : `${email} added. They can sign in with Google.`,
              );
              setEmail("");
              setName("");
              setPassword("");
              await onAdded();
            } catch (e) {
              toast.error(message(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Name
            <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Email
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            Role
            <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label} · {r.description}
                </option>
              ))}
            </select>
          </label>
          {role === "site_manager" && (
            <label>
              Site
              <select required value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                <option value="">Choose site</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <fieldset className="grid gap-2 text-sm">
            <legend className="mb-2">How they sign in</legend>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                checked={method === "password"}
                onChange={() => setMethod("password")}
              />
              Email and a password I set now
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                checked={method === "google"}
                onChange={() => setMethod("google")}
              />
              Their Google account with this email
            </label>
          </fieldset>
          {method === "password" && (
            <label>
              Temporary password
              <input
                type="text"
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <span className="text-[10px] text-muted-foreground">
                At least 8 characters. They can change it with "Forgot password?".
              </span>
            </label>
          )}
          <Button disabled={busy}>{busy ? "Adding…" : "Add user"}</Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
