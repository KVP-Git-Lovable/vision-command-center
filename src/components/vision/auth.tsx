import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import type { Role } from "@/lib/vision/roles";

const AuthContext = createContext<{
  user: User | null;
  /** The signed-in user's workspace, or "" when they have no access yet. */
  org: string;
  orgName: string;
  role: Role | null;
  name: string;
  loading: boolean;
  requestLogin: () => void;
  refresh: () => Promise<void>;
}>({
  user: null,
  org: "",
  orgName: "",
  role: null,
  name: "",
  loading: true,
  requestLogin: () => {},
  refresh: async () => {},
});
export const useVisionAuth = () => useContext(AuthContext);

/** Paths that render without the app shell and without a session. */
export const AUTH_PATHS = ["/login", "/reset-password"];

export function goToLogin() {
  const here = window.location.pathname + window.location.search;
  const redirect = AUTH_PATHS.includes(window.location.pathname) || here === "/" ? "" : here;
  window.location.assign(`/login${redirect ? `?redirect=${encodeURIComponent(redirect)}` : ""}`);
}

export function VisionAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null),
    [org, setOrg] = useState(""),
    [orgName, setOrgName] = useState(""),
    [role, setRole] = useState<Role | null>(null),
    [name, setName] = useState(""),
    [loading, setLoading] = useState(true);
  const qc = useQueryClient();
  async function refresh() {
    const { data } = await supabase.auth.getUser();
    setUser(data.user);
    if (data.user) {
      const [roles, profile] = await Promise.all([
        supabase
          .from("user_roles")
          .select("organization_id, role, organizations(name)")
          .eq("user_id", data.user.id)
          .limit(1),
        supabase.from("profiles").select("display_name").eq("id", data.user.id).maybeSingle(),
      ]);
      const r = roles.data?.[0];
      setOrg(r?.organization_id ?? "");
      setOrgName(r?.organizations?.name ?? "");
      setRole((r?.role as Role | undefined) ?? null);
      setName(profile.data?.display_name || data.user.email?.split("@")[0] || "User");
    } else {
      setOrg("");
      setOrgName("");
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
          if (event === "SIGNED_OUT") qc.clear();
          else void qc.invalidateQueries({ queryKey: ["vision"] });
        }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return (
    <AuthContext.Provider
      value={{ user, org, orgName, role, name, loading, requestLogin: goToLogin, refresh }}
    >
      {children}
    </AuthContext.Provider>
  );
}
