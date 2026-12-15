import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ScanLine, Video } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { useVisionAuth } from "@/components/vision/auth";
import { getPublicLiveStreams } from "@/lib/vision/stream";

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
    [password, setPassword] = useState(""),
    publicLiveFn = useServerFn(getPublicLiveStreams),
    { data: publicLive } = useQuery({
      queryKey: ["vision-public-live-streams"],
      queryFn: () => publicLiveFn(),
      staleTime: 60_000,
      retry: false,
    });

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

  async function google() {
    const r = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin + "/login" + window.location.search,
    });
    if (r.error) toast.error(r.error.message);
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
          {mode === "signin" && (
            <>
              <div className="my-6 flex items-center gap-3 text-[10px] text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                OR
                <span className="h-px flex-1 bg-border" />
              </div>
              <Button className="google-button w-full" variant="outline" onClick={google}>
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
            </>
          )}
        </div>
        {(publicLive?.cameras.length ?? 0) > 0 && (
          <Link
            to="/video-wall"
            className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <Video className="size-4" />
            Watch live cameras without signing in
          </Link>
        )}
      </div>
    </div>
  );
}
