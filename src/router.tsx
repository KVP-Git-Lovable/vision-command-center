import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // One client per request: a module-level QueryClient leaks cached data between SSR requests.
  const queryClient = new QueryClient({
    // Keep page data for half an hour after leaving a page, so coming back shows it at once
    // while it refreshes. Browser only: on the server this would hold a timer per request.
    defaultOptions: typeof window === "undefined" ? {} : { queries: { gcTime: 30 * 60 * 1000 } },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Fetch a page's code when its link is hovered or touched, before the click lands.
    defaultPreload: "intent",
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};
