import { useEffect, useState } from "react";
import { useVisionAuth } from "./auth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useWorkspace } from "./shared";
import type { Database } from "@/integrations/supabase/types";
export function SettingsPanel() {
  const auth = useVisionAuth(),
    { data: workspace } = useWorkspace(),
    [siteId, setSiteId] = useState(""),
    [name, setName] = useState(auth.name),
    [sender, setSender] = useState(""),
    [recipients, setRecipients] = useState(""),
    [policyId, setPolicyId] = useState(""),
    [enabled, setEnabled] = useState(false),
    [severity, setSeverity] = useState("critical"),
    [userId, setUserId] = useState(""),
    [role, setRole] = useState<Database["public"]["Enums"]["app_role"]>("operator");
  useEffect(() => {
    if (auth.role === "admin")
      void supabase
        .from("alert_policies")
        .select("*")
        .eq("organization_id", auth.org)
        .limit(1)
        .then(({ data }) => {
          const p = data?.[0];
          if (p) {
            setPolicyId(p.id);
            setSender(p.sender);
            setRecipients(p.recipients.join(", "));
            setEnabled(p.enabled);
            setSeverity(p.severity);
          }
        });
  }, [auth.org, auth.role]);
  return (
    <div className="mt-8 space-y-8">
      <form
        className="vision-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!auth.user) return;
          const { error } = await supabase
            .from("profiles")
            .update({ display_name: name })
            .eq("id", auth.user.id);
          if (error) toast.error(error.message);
          else {
            toast.success("Profile saved");
            await auth.refresh();
          }
        }}
      >
        <h3 className="text-sm">Your profile</h3>
        <label>
          Display name
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <Button>Save profile</Button>
      </form>
      {auth.role === "admin" && (
        <>
          <form
            className="vision-form border-t pt-7"
            onSubmit={async (e) => {
              e.preventDefault();
              const addresses = recipients
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean);
              if (
                enabled &&
                (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender) ||
                  addresses.some((x) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) ||
                  !addresses.length)
              ) {
                toast.error("Enter a verified sender and valid recipients");
                return;
              }
              const { error } = await supabase
                .from("alert_policies")
                .update({ sender, recipients: addresses, enabled, severity })
                .eq("id", policyId);
              if (error) toast.error(error.message);
              else toast.success("Email alert policy saved");
            }}
          >
            <h3 className="text-sm">Email alerts · Resend</h3>
            <label>
              Verified sender email
              <input
                type="email"
                value={sender}
                onChange={(e) => setSender(e.target.value)}
                placeholder="alerts@yourcompany.com"
              />
            </label>
            <label>
              Recipients, separated by commas
              <input value={recipients} onChange={(e) => setRecipients(e.target.value)} />
            </label>
            <label>
              Severity
              <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
                {["critical", "high", "medium", "low"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              Enable email alerts
            </label>
            <Button>Save email policy</Button>
          </form>
          <form
            className="vision-form border-t pt-7"
            onSubmit={async (e) => {
              e.preventDefault();
              const { error } = await supabase
                .from("user_roles")
                .insert({
                  user_id: userId,
                  organization_id: auth.org,
                  role,
                  ...(role === "site_manager" ? { site_id: siteId } : {}),
                });
              if (error) toast.error(error.message);
              else toast.success("Team access granted");
            }}
          >
            <h3 className="text-sm">Team access</h3>
            <label>
              Account ID
              <input value={userId} onChange={(e) => setUserId(e.target.value)} required />
            </label>
            <label>
              Role
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as Database["public"]["Enums"]["app_role"])}
              >
                {["admin", "safety_lead", "operator", "site_manager"].map((r) => (
                  <option key={r} value={r}>
                    {r.replace("_", " ")}
                  </option>
                ))}
              </select>
            </label>
            {role === "site_manager" && (
              <label>
                Assigned site
                <select required value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                  <option value="">Choose site</option>
                  {workspace?.sites.map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Button>Grant access</Button>
          </form>
        </>
      )}
    </div>
  );
}
