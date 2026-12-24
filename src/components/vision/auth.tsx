import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import type { Role } from "@/lib/vision/roles";
import { clearSnapshotUrls } from "@/lib/vision/snapshot-urls";
import { closeAllParked } from "@/lib/vision/parked-streams";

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
  const userId = useRef("");
  async function refresh() {
    const { data } = await supabase.auth.getUser();
    userId.current = data.user?.id ?? "";
    // Keep the same object for the same person, so the live updates channel isn't rebuilt.
    setUser((prev) =>
      prev && prev.id === data.user?.id && prev.updated_at === data.user.updated_at
        ? prev
        : data.user,
    );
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
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Supabase repeats SIGNED_IN each time the browser tab is shown again. That is not a new
      // sign-in, so the data already on screen stays valid.
      const samePerson = event === "SIGNED_IN" && session?.user.id === userId.current;
      if (["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event))
        setTimeout(() => {
          void refresh();
          if (event === "SIGNED_OUT") {
            qc.clear();
            clearSnapshotUrls();
            closeAllParked();
          } else if (!samePerson) void qc.invalidateQueries({ queryKey: ["vision"] });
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
