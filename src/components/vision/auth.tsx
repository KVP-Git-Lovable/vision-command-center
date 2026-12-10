import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { toast } from "sonner";
import { DEMO_ORG } from "@/lib/vision/data";
import { useQueryClient } from "@tanstack/react-query";
import type { Database } from "@/integrations/supabase/types";
type Role = Database["public"]["Enums"]["app_role"];
const AuthContext = createContext<{
  user: User | null;
  org: string;
  role: Role | null;
  name: string;
  loading: boolean;
  requestLogin: () => void;
  refresh: () => Promise<void>;
}>({
  user: null,
  org: DEMO_ORG,
  role: null,
  name: "",
  loading: true,
  requestLogin: () => {},
  refresh: async () => {},
});
export const useVisionAuth = () => useContext(AuthContext);
export function VisionAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null),
    [org, setOrg] = useState(DEMO_ORG),
    [role, setRole] = useState<Role | null>(null),
    [name, setName] = useState(""),
    [loading, setLoading] = useState(true),
    [open, setOpen] = useState(false),
    [workspace, setWorkspace] = useState(false);
  const qc = useQueryClient();
  async function refresh() {
    const { data } = await supabase.auth.getUser();
    setUser(data.user);
    if (data.user) {
      const [roles, profile] = await Promise.all([
        supabase.from("user_roles").select("*").eq("user_id", data.user.id).limit(1),
        supabase.from("profiles").select("display_name").eq("id", data.user.id).maybeSingle(),
      ]);
      const r = roles.data?.[0];
      setOrg(r?.organization_id ?? DEMO_ORG);
      setRole(r?.role ?? null);
      setName(profile.data?.display_name || data.user.email?.split("@")[0] || "Operator");
      setWorkspace(!r);
      setOpen(false);
    } else {
      setOrg(DEMO_ORG);
      setRole(null);
      setName("");
    }
    setLoading(false);
  }
  useEffect(() => {
    void refresh();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event))
        setTimeout(() => {
          void refresh();
          if (event !== "SIGNED_OUT") void qc.invalidateQueries({ queryKey: ["vision"] });
        }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return (
    <AuthContext.Provider
      value={{ user, org, role, name, loading, requestLogin: () => setOpen(true), refresh }}
    >
      {children}
      <LoginSheet open={open} onClose={() => setOpen(false)} />
      <WorkspaceSheet
        open={workspace}
        onDone={async () => {
          setWorkspace(false);
          await refresh();
        }}
      />
    </AuthContext.Provider>
  );
}
function LoginSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin"),
    [busy, setBusy] = useState(false),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/reset-password",
        });
        if (error) throw error;
        toast.success("Check your email for a password reset link");
      } else if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin, data: { full_name: name } },
        });
        if (error) throw error;
        toast.success("Check your email to confirm your account");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        onClose();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }
  async function oauth(provider: "google" | "lovable") {
    const r = await lovable.auth.signInWithOAuth(provider, {
      redirect_uri: window.location.origin,
    });
    if (r.error) toast.error(r.error.message);
  }
  return (
    <Sheet open={open} onOpenChange={onClose}>
      <SheetContent className="w-full sm:max-w-md">
        <SheetTitle>Welcome to Quickapp Vision</SheetTitle>
        <SheetDescription className="mt-2">
          Your workspace. Your cameras. Your team.
        </SheetDescription>
        <form onSubmit={submit} className="vision-form mt-8">
          {mode === "signup" && (
            <label>
              Display name
              <input required value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          )}
          <label>
            Email
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {mode !== "forgot" && (
            <label>
              Password
              <input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          <Button disabled={busy}>
            {busy
              ? "Please wait…"
              : mode === "signin"
                ? "Sign in"
                : mode === "signup"
                  ? "Create account"
                  : "Send reset link"}
          </Button>
          <div className="flex justify-between">
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => setMode(mode === "signup" ? "signin" : "signup")}
            >
              {mode === "signup" ? "Already have an account?" : "Create an account"}
            </Button>
            <Button type="button" variant="link" size="sm" onClick={() => setMode("forgot")}>
              Forgot password?
            </Button>
          </div>
        </form>
        <div className="mt-8 space-y-3">
          <Button
            className="google-button w-full"
            variant="outline"
            onClick={() => oauth("google")}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            Continue with Google
          </Button>
          <Button className="w-full" variant="outline" onClick={() => oauth("lovable")}>
            <LovableMark />
            Continue with Lovable
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
function WorkspaceSheet({ open, onDone }: { open: boolean; onDone: () => Promise<void> }) {
  const [name, setName] = useState(""),
    [industry, setIndustry] = useState("Manufacturing"),
    [busy, setBusy] = useState(false);
  return (
    <Sheet open={open}>
      <SheetContent className="w-full sm:max-w-md">
        <SheetTitle>Create your workspace</SheetTitle>
        <SheetDescription className="mt-2">
          Start with a sample site, then add your own cameras.
        </SheetDescription>
        <form
          className="vision-form mt-8"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const { error } = await supabase.rpc("vision_create_workspace", {
              workspace_name: name,
              industry_name: industry,
            });
            setBusy(false);
            if (error) toast.error(error.message);
            else await onDone();
          }}
        >
          <label>
            Organization name
            <input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Industry
            <select value={industry} onChange={(e) => setIndustry(e.target.value)}>
              {["Automotive", "Manufacturing", "Retail", "Education", "Healthcare", "Logistics"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <Button disabled={busy}>{busy ? "Creating workspace…" : "Create workspace"}</Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
