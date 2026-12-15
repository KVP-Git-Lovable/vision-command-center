import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it.each(["/public/relay", "/public/relay/", "/relay", "/relay/"])(
    "redirects the relay directory %s to camera setup",
    async (path) => {
      const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
      const match = router.matchRoutes(path).at(-1);
      expect(match?.routeId).not.toBe(rootRouteId);
      const route = match ? router.routesById[match.routeId] : undefined;
      expect(route?.options.beforeLoad).toBeTypeOf("function");
      try {
        await (route?.options.beforeLoad as () => unknown)();
        expect.fail("Expected a redirect to camera setup");
      } catch (error) {
        expect(error).toMatchObject({ options: { to: "/sites-cameras", replace: true } });
      }
    },
  );

  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
});
