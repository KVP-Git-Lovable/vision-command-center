import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/relay")({
  beforeLoad: () => {
    throw redirect({ to: "/sites-cameras", replace: true });
  },
});