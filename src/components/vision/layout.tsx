import { useEffect, useState } from "react";
import { Link, useLocation, useRouter } from "@tanstack/react-router";
import {
  Bell,
  Camera,
  LayoutDashboard,
  Monitor,
  ScanLine,
  Building2,
  Sun,
  Moon,
  LogOut,
  ChevronDown,
  Sparkles,
  Download,
  WifiOff,
  Settings,
  ShieldCheck,
  Loader2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVisionAuth, AUTH_PATHS, goToLogin } from "./auth";
import { roleLabel } from "@/lib/vision/roles";
import { useWorkspace } from "./shared";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { SettingsPanel } from "./settings";
import { cn } from "@/lib/utils";
/** Pages behind the side menu; their code is fetched in the background once the app is open. */
const MENU_PAGES = [
  "/",
  "/incidents",
  "/video-wall",
  "/detection-studio",
  "/sites-cameras",
] as const;
const ADMIN_PAGES = ["/admin/users", "/admin/master-data"] as const;
/** Remembers on this device whether the side menu is shrunk to icons. */
const MENU_KEY = "vision-menu-collapsed";
type InstallEvent = Event & { prompt: () => Promise<void> };
export function VisionLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation(),
    router = useRouter();
  const [dark, setDark] = useState(true),
    [online, setOnline] = useState(true),
    [notifications, setNotifications] = useState(false),
    [settings, setSettings] = useState(false),
    [collapsed, setCollapsed] = useState(false),
    [menuOpen, setMenuOpen] = useState(false),
    [install, setInstall] = useState<InstallEvent | null>(null);
  const auth = useVisionAuth(),
    { data } = useWorkspace(),
    qc = useQueryClient();
  const bare = AUTH_PATHS.includes(location.pathname);
  useEffect(() => {
    if (!auth.loading && !auth.user && !bare) goToLogin();
  }, [auth.loading, auth.user, bare]);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  useEffect(() => {
    setDark(location.pathname === "/" || location.pathname === "/video-wall");
  }, [location.pathname]);
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(MENU_KEY);
    } catch {
      /* storage blocked: use the default */
    }
    // Until the person chooses, narrow screens start with the icon-only menu.
    setCollapsed(saved ? saved === "1" : window.innerWidth < 1024);
  }, []);
  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(MENU_KEY, next ? "1" : "0");
    } catch {
      /* storage blocked: the choice lasts until reload */
    }
  }
  useEffect(() => setMenuOpen(false), [location.pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);
  useEffect(() => {
    const changed = () => setOnline(navigator.onLine),
      onInstall = (e: Event) => {
        e.preventDefault();
        setInstall(e as InstallEvent);
      };
    window.addEventListener("online", changed);
    window.addEventListener("offline", changed);
    window.addEventListener("beforeinstallprompt", onInstall);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js");
    return () => {
      window.removeEventListener("online", changed);
      window.removeEventListener("offline", changed);
      window.removeEventListener("beforeinstallprompt", onInstall);
    };
  }, []);
  useEffect(() => {
    if (!auth.user) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel(`vision-${auth.org}-${Math.random()}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "incidents",
          filter: `organization_id=eq.${auth.org}`,
        },
        () => {
          toast.warning("New incident detected");
          clearTimeout(timer);
          timer = setTimeout(() => {
            void qc.invalidateQueries({ queryKey: ["vision", auth.org] });
          }, 300);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "incidents",
          filter: `organization_id=eq.${auth.org}`,
        },
        () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            void qc.invalidateQueries({ queryKey: ["vision", auth.org] });
          }, 300);
        },
      )
      .subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [auth.org, auth.user, qc]);
  // Once the first page has its data, fetch the code and data of the other pages so a click never waits.
  const ready = !!data;
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      for (const to of auth.role === "admin" ? [...MENU_PAGES, ...ADMIN_PAGES] : MENU_PAGES)
        void router.preloadRoute({ to }).catch(() => undefined);
      void import("./page-queries")
        .then((m) => m.prefetchPages(qc, auth.org, auth.role === "admin"))
        .catch(() => undefined);
    }, 500);
    return () => clearTimeout(timer);
  }, [ready, auth.org, auth.role, router, qc]);
  const pending = data?.incidents.filter((i) => i.status === "unreviewed") ?? [];
  useEffect(() => {
    if (!auth.user || !auth.org) return;
    const timer = setInterval(() => {
      if (!navigator.onLine) return;
      void supabase.rpc("vision_escalate_due", { _org: auth.org }).then(({ data: count }) => {
        if (count) void qc.invalidateQueries({ queryKey: ["vision", auth.org] });
      });
    }, 30000);
    return () => clearInterval(timer);
  }, [auth.org, auth.user, qc]);
  if (bare) return <>{children}</>;
  if (auth.loading || !auth.user)
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  if (auth.user && !auth.org)
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="panel max-w-md p-8 text-center">
          <h1 className="text-xl">No access yet</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            You're signed in as {auth.user.email}, but this account hasn't been added to a
            workspace. Ask your admin to add you under Users, then sign in again.
          </p>
          <Button className="mt-6" variant="outline" onClick={() => supabase.auth.signOut()}>
            <LogOut />
            Sign out
          </Button>
        </div>
      </div>
    );
  const menu = [
    { to: "/", label: "Command Center", icon: LayoutDashboard },
    { to: "/video-wall", label: "Video Wall", icon: Monitor, count: data?.cameras.length ?? 0 },
    { to: "/incidents", label: "Incidents", icon: Bell, alerts: pending.length },
    { to: "/detection-studio", label: "Detection Studio", icon: ScanLine },
    { to: "/sites-cameras", label: "Sites & Cameras", icon: Camera },
    ...(auth.role === "admin"
      ? [{ to: "/admin", label: "Admin", icon: ShieldCheck } as const]
      : []),
  ] as const;
  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="flex items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="-ml-2 md:hidden"
              title="Open menu"
              aria-label="Open menu"
              aria-expanded={menuOpen}
              aria-controls="side-menu"
              onClick={() => setMenuOpen(true)}
            >
              <Menu />
            </Button>
            <Link to="/" className="flex items-center gap-3">
              <div className="flex size-9 items-center justify-center rounded-md bg-accent-gold text-primary-foreground">
                <ScanLine className="size-6" />
              </div>
              <div>
                <div className="text-base font-semibold">
                  quickapp<span className="ml-1 text-accent-bronze">vision</span>
                </div>
                <div className="mt-0.5 text-[9px] opacity-60">VIDEO INTELLIGENCE</div>
              </div>
            </Link>
          </div>
          <div className="hidden items-center gap-3 text-xs text-muted-foreground md:flex">
            <Building2 className="size-4" />
            <span>{auth.user ? auth.orgName || "Your workspace" : "Live cameras"}</span>
            <ChevronDown className="size-3" />
          </div>
          <div className="flex items-center gap-2">
            <span className="mr-3 hidden items-center gap-2 text-[11px] text-success lg:flex">
              <span className="status-dot pulse" />
              System operational
            </span>
            {install && (
              <Button
                variant="ghost"
                size="icon"
                title="Install app"
                onClick={() => install.prompt()}
              >
                <Download />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              title={dark ? "Light mode" : "Dark mode"}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="Notifications"
              className="relative"
              onClick={() => setNotifications(true)}
            >
              <Bell />
              {pending.length > 0 && (
                <span className="absolute right-1 top-1 size-1.5 rounded-full bg-destructive" />
              )}
            </Button>
            <div className="mx-2 h-6 border-l border-border" />
            {auth.user ? (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Workspace settings"
                  onClick={() => setSettings(true)}
                >
                  <Settings />
                </Button>
                <div className="hidden text-right sm:block">
                  <p className="text-xs font-medium">{auth.name}</p>
                  <p className="mt-1 text-[10px] text-muted-foreground">{roleLabel(auth.role)}</p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Sign out"
                  onClick={() => supabase.auth.signOut()}
                >
                  <LogOut />
                </Button>
              </>
            ) : (
              <Button size="sm" onClick={auth.requestLogin}>
                Sign in
              </Button>
            )}
          </div>
        </div>
      </header>
      <div className="flex">
        {menuOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/60 md:hidden"
            onClick={() => setMenuOpen(false)}
          />
        )}
        <aside
          id="side-menu"
          className={cn("side-menu", collapsed && "collapsed", menuOpen && "open")}
        >
          <button
            type="button"
            className="side-toggle hidden md:flex"
            title={collapsed ? "Expand menu" : "Collapse menu"}
            aria-label={collapsed ? "Expand menu" : "Collapse menu"}
            aria-expanded={!collapsed}
            aria-controls="side-menu"
            onClick={toggleCollapsed}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-4 shrink-0" />
            ) : (
              <PanelLeftClose className="size-4 shrink-0" />
            )}
            <span className="side-label">Collapse</span>
          </button>
          <button
            type="button"
            className="side-toggle flex md:hidden"
            onClick={() => setMenuOpen(false)}
          >
            <PanelLeftClose className="size-4 shrink-0" />
            Close menu
          </button>
          <nav aria-label="Pages">
            {menu.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="nav-link"
                activeProps={{ className: "nav-link active" }}
                activeOptions={{ exact: item.to === "/" }}
                title={collapsed ? item.label : undefined}
                aria-label={collapsed ? item.label : undefined}
                onClick={() => setMenuOpen(false)}
              >
                <item.icon className="size-4 shrink-0" />
                <span className="side-label">{item.label}</span>
                {"count" in item && (
                  <span className="side-label ml-auto text-[10px] text-muted-foreground">
                    {item.count}
                  </span>
                )}
                {"alerts" in item && item.alerts > 0 && (
                  <>
                    <span className="side-label ml-auto rounded bg-destructive/15 px-1.5 text-[10px] text-destructive">
                      {item.alerts}
                    </span>
                    <span className="side-dot" />
                  </>
                )}
              </Link>
            ))}
          </nav>
        </aside>
        <div className="min-w-0 flex-1">
          {!online && (
            <div className="flex items-center justify-center gap-2 bg-warning/15 py-2 text-xs text-warning">
              <WifiOff className="size-4" />
              Offline · new checks are paused
            </div>
          )}
          <main className="page-main mx-auto max-w-[1600px] p-7">{children}</main>
          <footer className="mx-auto flex max-w-[1600px] flex-wrap justify-between gap-3 border-t border-border px-7 py-4 text-[10px] text-muted-foreground">
            <span>
              Quickapp Vision <span className="mx-2">/</span> Intelligence with human oversight
            </span>
            <span>Workspace data · private snapshots</span>
          </footer>
        </div>
      </div>
      <Sheet open={notifications} onOpenChange={setNotifications}>
        <SheetContent className="max-w-2xl">
          <SheetTitle>Notifications</SheetTitle>
          <SheetDescription>{pending.length} incidents awaiting review</SheetDescription>
          <div className="mt-6 space-y-5">
            {pending.map((i) => (
              <Link
                key={i.id}
                to="/incidents"
                onClick={() => setNotifications(false)}
                className="block border-b border-border pb-4"
              >
                <p className="text-xs text-accent-gold">{i.severity.toUpperCase()}</p>
                <p className="mt-2 text-sm">{i.summary}</p>
              </Link>
            ))}
            {!pending.length && (
              <p className="text-sm text-muted-foreground">You're all caught up.</p>
            )}
          </div>
        </SheetContent>
      </Sheet>
      <Sheet open={settings} onOpenChange={setSettings}>
        <SheetContent className="max-w-2xl">
          <SheetTitle>Workspace settings</SheetTitle>
          <SheetDescription>Profile, team access and email alerts</SheetDescription>
          <SettingsPanel />
        </SheetContent>
      </Sheet>
    </div>
  );
}
