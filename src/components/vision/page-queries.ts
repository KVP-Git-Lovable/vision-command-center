import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { listSiteRelays } from "@/lib/vision/relay.functions";
import { getLiveStreams, getPublicLiveStreams } from "@/lib/vision/stream";
import { listUsers } from "@/lib/vision/users.functions";

// The data each page needs beyond the shared workspace. The page and the background fetch use
// the same definitions, so a page opens with its data already there.
const FRESH_MS = 30_000;

export const usersQuery = (org: string) =>
  queryOptions({
    queryKey: ["vision-users", org],
    queryFn: () => listUsers(),
    staleTime: FRESH_MS,
  });

export const relaysQuery = (org: string) =>
  queryOptions({
    queryKey: ["vision-relays", org],
    queryFn: () => listSiteRelays({ data: { organizationId: org } }),
    staleTime: FRESH_MS,
  });

export const usageQuery = (org: string) =>
  queryOptions({
    queryKey: ["vision-usage", org],
    queryFn: async () => {
      const [budget, rows] = await Promise.all([
        supabase.from("organizations").select("daily_ai_budget").eq("id", org).single(),
        supabase
          .from("camera_daily_usage")
          .select("*")
          .eq("organization_id", org)
          .order("usage_day", { ascending: false })
          .limit(200),
      ]);
      if (budget.error) throw new Error(budget.error.message);
      if (rows.error) throw new Error(rows.error.message);
      return { budget: Number(budget.data.daily_ai_budget), rows: rows.data };
    },
    staleTime: FRESH_MS,
  });

export const liveStreamsQuery = (org: string) =>
  queryOptions({
    queryKey: ["vision-live-streams", org],
    queryFn: () => getLiveStreams(),
    staleTime: 60_000,
    retry: false,
  });

export const publicLiveStreamsQuery = () =>
  queryOptions({
    queryKey: ["vision-public-live-streams"],
    queryFn: () => getPublicLiveStreams(),
    staleTime: 60_000,
    retry: false,
  });

/** Fetches every page's data in the background. Failures are left for the page itself to show. */
export function prefetchPages(qc: QueryClient, org: string, isAdmin: boolean) {
  void qc.prefetchQuery(liveStreamsQuery(org));
  void qc.prefetchQuery(publicLiveStreamsQuery());
  void qc.prefetchQuery(usageQuery(org));
  if (!isAdmin) return;
  void qc.prefetchQuery(relaysQuery(org));
  void qc.prefetchQuery(usersQuery(org));
}
