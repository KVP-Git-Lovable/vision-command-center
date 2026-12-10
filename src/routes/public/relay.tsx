import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/public/relay")({
  beforeLoad: () => {
    throw redirect({ to: "/sites-cameras", replace: true });
  },
});