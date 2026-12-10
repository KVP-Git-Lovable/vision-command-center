import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export async function hashRelaySecret(secret: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret))),
  )
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}

export async function authenticateRelay(client: SupabaseClient<Database>, secret: string | null) {
  if (!secret || !/^[a-f0-9]{64}$/.test(secret)) return null;
  const hash = await hashRelaySecret(secret);
  const { data } = await client
    .from("edge_gateways")
    .select("id,organization_id,site_id,key_scope")
    .eq("ingest_secret_hash", hash)
    .eq("revoked", false)
    .limit(1)
    .maybeSingle();
  return data;
}
