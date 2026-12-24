import { supabase } from "@/integrations/supabase/client";

/** How long a picture link works, and how long we reuse it (safely before it runs out). */
const LINK_SECONDS = 1800;
const REUSE_MS = 25 * 60 * 1000;
const MAX_BATCH = 100;

type Entry = { url: string; expires: number };
type Waiting = { promise: Promise<string>; resolve: (url: string) => void };

// Browser-only (filled from effects). Reusing a link keeps its address the same, so the browser
// can show the picture from its own cache instead of downloading it again on every page visit.
const links = new Map<string, Entry>();
let waiting = new Map<string, Map<string, Waiting>>();
let scheduled = false;

const keyOf = (bucket: string, path: string) => `${bucket}/${path}`;

/** A link that is still good, or "" when one has to be requested. */
export function cachedSnapshotUrl(bucket: string, path: string) {
  const entry = links.get(keyOf(bucket, path));
  return entry && entry.expires > Date.now() ? entry.url : "";
}

/** Gets a picture link. Requests made together are sent to the backend as one call. */
export function snapshotUrl(bucket: string, path: string): Promise<string> {
  const cached = cachedSnapshotUrl(bucket, path);
  if (cached) return Promise.resolve(cached);
  const paths = waiting.get(bucket) ?? new Map<string, Waiting>();
  waiting.set(bucket, paths);
  const queued = paths.get(path);
  if (queued) return queued.promise;
  let resolve: (url: string) => void = () => {};
  const promise = new Promise<string>((r) => (resolve = r));
  paths.set(path, { promise, resolve });
  if (!scheduled) {
    scheduled = true;
    setTimeout(flush, 0);
  }
  return promise;
}

function flush() {
  const batches = waiting;
  waiting = new Map();
  scheduled = false;
  for (const [bucket, paths] of batches) {
    const all = [...paths];
    for (let i = 0; i < all.length; i += MAX_BATCH) void sign(bucket, all.slice(i, i + MAX_BATCH));
  }
}

let session = 0;

async function sign(bucket: string, batch: [string, Waiting][]) {
  const startedIn = session;
  const urls = new Map<string, string>();
  try {
    const { data } = await supabase.storage.from(bucket).createSignedUrls(
      batch.map(([path]) => path),
      LINK_SECONDS,
    );
    for (const row of data ?? []) if (row.path && row.signedUrl) urls.set(row.path, row.signedUrl);
  } catch {
    // Shown as a missing picture; the next visit asks again.
  }
  const current = startedIn === session;
  for (const [path, { resolve }] of batch) {
    const url = current ? (urls.get(path) ?? "") : "";
    if (url) links.set(keyOf(bucket, path), { url, expires: Date.now() + REUSE_MS });
    resolve(url);
  }
}

/** Drops one link, for example when its picture failed to load. */
export function forgetSnapshotUrl(bucket: string, path: string) {
  links.delete(keyOf(bucket, path));
}

/** Drops every link. Called on sign-out so the next person on this device starts clean. */
export function clearSnapshotUrls() {
  session += 1;
  links.clear();
}
