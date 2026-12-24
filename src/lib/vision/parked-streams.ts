/** How long a live connection stays open after its tile leaves the screen. */
export const PARK_MS = 60_000;

export type LiveConnection = {
  pc: RTCPeerConnection;
  stream: MediaStream;
  /** Address that ends this viewing on the relay. */
  sessionUrl: string | null;
  token: string;
};

// Connecting to a camera takes a few seconds. Holding the connection for a minute after leaving
// the Video Wall means coming back shows moving video at once.
const parked = new Map<string, { connection: LiveConnection; timer: number }>();

export function closeConnection({
  pc,
  sessionUrl,
  token,
}: Pick<LiveConnection, "sessionUrl" | "token"> & { pc: RTCPeerConnection | null }) {
  if (pc) pc.onconnectionstatechange = null;
  pc?.close();
  if (sessionUrl)
    void fetch(sessionUrl, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => undefined);
}

export function parkConnection(key: string, connection: LiveConnection) {
  dropParked(key);
  connection.pc.onconnectionstatechange = () => {
    if (connection.pc.connectionState !== "connected") dropParked(key);
  };
  parked.set(key, { connection, timer: window.setTimeout(() => dropParked(key), PARK_MS) });
}

/** Hands back a held connection that still works, if there is one. The caller now owns it. */
export function takeParked(key: string): LiveConnection | null {
  const entry = parked.get(key);
  if (!entry) return null;
  if (entry.connection.pc.connectionState !== "connected") {
    dropParked(key);
    return null;
  }
  window.clearTimeout(entry.timer);
  parked.delete(key);
  entry.connection.pc.onconnectionstatechange = null;
  return entry.connection;
}

function dropParked(key: string) {
  const entry = parked.get(key);
  if (!entry) return;
  window.clearTimeout(entry.timer);
  parked.delete(key);
  closeConnection(entry.connection);
}

/** Ends every held connection. Called on sign-out. */
export function closeAllParked() {
  for (const key of [...parked.keys()]) dropParked(key);
}
