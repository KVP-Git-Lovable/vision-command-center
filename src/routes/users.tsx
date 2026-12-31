import { createFileRoute, redirect } from "@tanstack/react-router";

// Users moved under Admin; old links and bookmarks still work.
export const Route = createFileRoute("/users")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/users", replace: true });
  },
});
