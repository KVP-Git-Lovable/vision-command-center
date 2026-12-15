import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ScanLine } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useVisionAuth } from "@/components/vision/auth";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Sign in · Quickapp Vision" },
      { name: "description", content: "Sign in to your Quickapp Vision workspace." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Login,
});

/** Only same-site paths are followed after sign-in. */
function safeRedirect() {
  const r = new URLSearchParams(window.location.search).get("redirect") ?? "/";
  return r.startsWith("/") && !r.startsWith("//") && !r.startsWith("/login") ? r : "/";
}

function Login() {
  const auth = useVisionAuth(),
    [mode, setMode] = useState<"signin" | "forgot">("signin"),
    [busy, setBusy] = useState(false),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState("");

  useEffect(() => {
    if (!auth.loading && auth.user) window.location.replace(safeRedirect());
  }, [auth.loading, auth.user]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/reset-password",
        });
        if (error) throw error;
        toast.success("If that email has an account, a reset link is on its way");
        setMode("signin");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center justify-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-md bg-accent-gold text-primary-foreground">
            <ScanLine className="size-6" />
          </div>
          <div>
            <div className="text-lg font-semibold">
              quickapp<span className="ml-1 text-accent-bronze">vision</span>
            </div>
            <div className="mt-0.5 text-[9px] opacity-60">VIDEO INTELLIGENCE</div>
          </div>
        </div>
        <div className="panel p-8">
          <h1 className="text-xl">{mode === "signin" ? "Sign in" : "Reset your password"}</h1>
          <p className="mt-2 text-xs text-muted-foreground">
            {mode === "signin"
              ? "Accounts are created by your workspace admin."
              : "We'll email you a link to set a new password."}
          </p>
          <form onSubmit={submit} className="vision-form mt-6">
            <label>
              Email
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            {mode === "signin" && (
              <label>
                Password
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            )}
            <Button disabled={busy}>
              {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Send reset link"}
            </Button>
            <Button
              type="button"
              variant="link"
              size="sm"
              className="self-start px-0"
              onClick={() => setMode(mode === "signin" ? "forgot" : "signin")}
            >
              {mode === "signin" ? "Forgot password?" : "Back to sign in"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
