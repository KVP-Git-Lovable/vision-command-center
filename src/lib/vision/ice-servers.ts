/**
 * WHEP servers (MediaMTX included) list their STUN/TURN servers in the `Link` header of an
 * OPTIONS response, e.g.
 *   <turn:cctv.example.com:3478>; rel="ice-server"; username="u"; credential="p"; credential-type="password"
 * Using them lets WebRTC work on networks that block direct UDP (many mobile and office networks).
 */
export function parseIceLinkHeader(header: string | null): RTCIceServer[] {
  if (!header) return [];
  const servers: RTCIceServer[] = [];
  // Split on commas that start a new <...> entry (URLs and quoted values can contain commas).
  for (const entry of header.split(/,\s*(?=<)/)) {
    const url = /^\s*<([^>]+)>/.exec(entry)?.[1];
    if (!url || !/rel="?ice-server"?/i.test(entry)) continue;
    const param = (name: string) =>
      new RegExp(`;\\s*${name}="([^"]*)"`, "i").exec(entry)?.[1] ??
      new RegExp(`;\\s*${name}=([^;\\s]+)`, "i").exec(entry)?.[1];
    const username = param("username");
    const credential = param("credential");
    servers.push(username && credential ? { urls: url, username, credential } : { urls: url });
  }
  return servers;
}

/** Asks the WHEP endpoint for its ICE servers; returns [] if it lists none or the request fails. */
export async function fetchIceServers(whepUrl: string, token: string): Promise<RTCIceServer[]> {
  try {
    const res = await fetch(whepUrl, {
      method: "OPTIONS",
      headers: { Authorization: `Bearer ${token}` },
    });
    return parseIceLinkHeader(res.headers.get("Link"));
  } catch {
    return [];
  }
}
