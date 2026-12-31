import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { Database, Users } from "lucide-react";
import { useVisionAuth } from "@/components/vision/auth";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [{ title: "Admin · Quickapp Vision" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminLayout,
});

const TABS = [
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/master-data", label: "Master data", icon: Database },
] as const;

function AdminLayout() {
  const auth = useVisionAuth();
  if (auth.role !== "admin")
    return (
      <div className="panel p-8 text-sm text-muted-foreground">
        Only workspace admins can open this page.
      </div>
    );
  return (
    <>
      <nav aria-label="Admin sections" className="mb-7 flex gap-1 border-b border-border">
        {TABS.map((tab) => (
          <Link
            key={tab.to}
            to={tab.to}
            className="-mb-px flex items-center gap-2 border-b-2 border-transparent px-4 py-3 text-sm text-muted-foreground hover:text-foreground"
            activeProps={{ className: "border-primary! text-foreground! font-medium" }}
          >
            <tab.icon className="size-4" />
            {tab.label}
          </Link>
        ))}
      </nav>
      <Outlet />
    </>
  );
}
