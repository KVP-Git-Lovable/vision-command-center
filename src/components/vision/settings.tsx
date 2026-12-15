import { useEffect, useState } from "react";
import { useVisionAuth } from "./auth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
export function SettingsPanel() {
  const auth = useVisionAuth(),
    [name, setName] = useState(auth.name),
    [sender, setSender] = useState(""),
    [recipients, setRecipients] = useState(""),
    [policyId, setPolicyId] = useState(""),
    [enabled, setEnabled] = useState(false),
    [severity, setSeverity] = useState("critical");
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
          <div className="border-t pt-7">
            <h3 className="text-sm">Team access</h3>
            <p className="mt-2 text-xs text-muted-foreground">
              Add people and choose what they can do on the Users page.
            </p>
            <Link to="/users" className="mt-4 inline-block text-sm text-primary underline">
              Open Users
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
