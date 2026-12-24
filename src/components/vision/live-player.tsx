import { useEffect, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { getPublicStreamToken, getStreamToken } from "@/lib/vision/stream";
import { closeConnection, parkConnection, takeParked } from "@/lib/vision/parked-streams";
import { fetchIceServers } from "@/lib/vision/ice-servers";

type State = "connecting" | "live" | "error";

/** Viewer passes last 5 minutes; HLS playback renews its pass every 4. */
const TOKEN_REFRESH_MS = 4 * 60 * 1000;

/**
 * Plays one camera live from MediaMTX: WebRTC (WHEP) first, HLS as fallback where the
 * browser can play HLS natively. Until video arrives (or if it fails) it shows `fallback`,
 * normally the camera's latest snapshot, so the tile never goes blank.
 * Browser-only: all work happens in effects, so server rendering is unaffected.
 */
export function LivePlayer({
  cameraId,
  fallback,
  className = "camera-image",
  publicAccess = false,
}: {
  cameraId: string;
  fallback: ReactNode;
  className?: string;
  /** Use the signed-out pass (only works when the server has LIVE_STREAMS_PUBLIC on). */
  publicAccess?: boolean;
}) {
  const signedInTokenFn = useServerFn(getStreamToken);
  const publicTokenFn = useServerFn(getPublicStreamToken);
  const tokenFn = publicAccess ? publicTokenFn : signedInTokenFn;
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<State>("connecting");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  // Which path the video arrived by: WebRTC (~1 s behind) or HLS (a few seconds behind).
  const [via, setVia] = useState<"WebRTC" | "HLS" | null>(null);

  useEffect(() => {
    let cancelled = false;
    const parkKey = `${publicAccess ? "public" : "user"}:${cameraId}`;
    const videoEl = video.current;
    let pc: RTCPeerConnection | null = null;
    let sessionUrl: string | null = null;
    let sessionToken = "";
    let failTimer: number | undefined;
    let hls: import("hls.js").default | null = null;
    let refreshTimer: number | undefined;

    const fail = (reason: string) => {
      if (cancelled) return;
      setMessage(reason);
      setState("error");
    };

    // HLS fallback. hls.js is used wherever the browser supports it (all desktop browsers,
    // Android, iOS 17.1+), because it can send the viewer pass as an Authorization header:
    // MediaMTX then never answers with a Basic-auth challenge, so the browser never pops up
    // a username/password box. Native HLS is only the last resort (older iPhones).
    async function tryHls(hlsUrl: string | null, token: string, reason: string) {
      const el = video.current;
      if (!hlsUrl || !el || cancelled) return fail(reason);
      el.srcObject = null;
      setVia("HLS");
      const { default: Hls } = await import("hls.js");
      if (cancelled) return;
      if (Hls.isSupported()) {
        // MediaMTX checks the pass on every HLS request, and passes last 5 minutes, so a
        // tile that keeps playing must swap in a fresh pass before the old one runs out.
        let current = token;
        refreshTimer = window.setInterval(() => {
          tokenFn({ data: { cameraId } })
            .then((next) => {
              if (!cancelled) current = next.token;
            })
            .catch(() => undefined);
        }, TOKEN_REFRESH_MS);
        hls = new Hls({
          lowLatencyMode: true,
          liveSyncDurationCount: 2,
          // After a stall on a weak network, speed up slightly to catch up with live
          // instead of staying behind for the rest of the session.
          liveMaxLatencyDurationCount: 5,
          maxLiveSyncPlaybackRate: 1.5,
          xhrSetup: (xhr) => xhr.setRequestHeader("Authorization", `Bearer ${current}`),
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) fail(`${reason} · HLS ${data.details}`);
        });
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          void el.play().catch(() => undefined);
          if (!cancelled) setState("live");
        });
        hls.loadSource(hlsUrl);
        hls.attachMedia(el);
        return;
      }
      if (!el.canPlayType("application/vnd.apple.mpegurl")) return fail(reason);
      el.src = hlsUrl;
      el.onerror = () => fail(`${reason} · HLS playback failed`);
      try {
        await el.play();
        if (!cancelled) setState("live");
      } catch {
        fail(`${reason} · HLS playback failed`);
      }
    }

    // Coming back to a tile whose connection was kept open: show it straight away.
    function resume() {
      const held = takeParked(parkKey);
      if (!held || !videoEl) return false;
      pc = held.pc;
      sessionUrl = held.sessionUrl;
      sessionToken = held.token;
      pc.onconnectionstatechange = () => {
        if (!pc || cancelled) return;
        window.clearTimeout(failTimer);
        // The old pass may have run out, so a lost connection starts over with a new one.
        if (pc.connectionState === "failed") setAttempt((n) => n + 1);
        if (pc.connectionState === "disconnected")
          failTimer = window.setTimeout(() => setAttempt((n) => n + 1), 5000);
      };
      videoEl.srcObject = held.stream;
      void videoEl.play().catch(() => undefined);
      setMessage("");
      setVia("WebRTC");
      setState("live");
      return true;
    }

    async function start() {
      if (resume()) return;
      setState("connecting");
      setMessage("");
      setVia(null);
      let access: Awaited<ReturnType<typeof getStreamToken>>;
      try {
        access = await tokenFn({ data: { cameraId } });
      } catch (e) {
        return fail(e instanceof Error ? e.message : "Live stream unavailable");
      }
      if (cancelled) return;
      sessionToken = access.token;
      try {
        // TURN servers from the relay let WebRTC through networks that block direct UDP.
        const iceServers = await fetchIceServers(access.whepUrl, access.token);
        if (cancelled) return;
        pc = new RTCPeerConnection({ iceServers });
        pc.addTransceiver("video", { direction: "recvonly" });
        pc.addTransceiver("audio", { direction: "recvonly" });
        pc.ontrack = (event) => {
          const el = video.current;
          if (!el || cancelled) return;
          if (!el.srcObject) el.srcObject = event.streams[0] ?? new MediaStream([event.track]);
          void el.play().catch(() => undefined);
        };
        pc.onconnectionstatechange = () => {
          if (!pc || cancelled) return;
          if (pc.connectionState === "connected") {
            window.clearTimeout(failTimer);
            setVia("WebRTC");
            setState("live");
          }
          if (pc.connectionState === "failed")
            void tryHls(access.hlsUrl, access.token, "WebRTC connection failed");
          if (pc.connectionState === "disconnected") {
            failTimer = window.setTimeout(() => fail("Stream disconnected"), 5000);
          }
        };
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await new Promise<void>((resolve) => {
          if (!pc || pc.iceGatheringState === "complete") return resolve();
          const done = () => resolve();
          pc.addEventListener("icegatheringstatechange", () => {
            if (pc?.iceGatheringState === "complete") done();
          });
          window.setTimeout(done, 2000);
        });
        const response = await fetch(access.whepUrl, {
          method: "POST",
          headers: { "Content-Type": "application/sdp", Authorization: `Bearer ${access.token}` },
          body: pc.localDescription?.sdp ?? offer.sdp ?? "",
        });
        if (!response.ok) throw new Error(`Relay refused the stream (${response.status})`);
        const location = response.headers.get("Location");
        if (location) sessionUrl = new URL(location, access.whepUrl).toString();
        const answer = await response.text();
        if (cancelled) return;
        await pc.setRemoteDescription({ type: "answer", sdp: answer });
        failTimer = window.setTimeout(() => {
          if (pc?.connectionState !== "connected")
            void tryHls(access.hlsUrl, access.token, "No video received");
        }, 10000);
      } catch (e) {
        pc?.close();
        pc = null;
        await tryHls(access.hlsUrl, access.token, e instanceof Error ? e.message : "WebRTC failed");
      }
    }

    void start();
    return () => {
      cancelled = true;
      window.clearTimeout(failTimer);
      window.clearInterval(refreshTimer);
      hls?.destroy();
      const stream = videoEl?.srcObject;
      // A working connection is kept for a minute in case the viewer comes straight back.
      if (!hls && pc?.connectionState === "connected" && stream instanceof MediaStream)
        parkConnection(parkKey, { pc, stream, sessionUrl, token: sessionToken });
      else closeConnection({ pc, sessionUrl, token: sessionToken });
      if (videoEl) {
        videoEl.pause();
        videoEl.srcObject = null;
        videoEl.removeAttribute("src");
      }
    };
  }, [cameraId, attempt, publicAccess]);

  // The office PC or its internet can drop for a moment: retry by itself every 15 s.
  useEffect(() => {
    if (state !== "error") return;
    const timer = window.setTimeout(() => setAttempt((n) => n + 1), 15000);
    return () => window.clearTimeout(timer);
  }, [state]);

  return (
    <div className="relative">
      <video
        ref={video}
        className={`${className} bg-black ${state === "live" ? "" : "hidden"}`}
        muted
        autoPlay
        playsInline
        aria-label="Live camera stream"
      />
      {state !== "live" && fallback}
      <div className="pointer-events-none absolute bottom-10 left-4 z-10 flex items-center gap-2">
        {state === "live" ? (
          <span className="rounded bg-destructive px-2 py-0.5 text-[10px] font-semibold text-white">
            ● LIVE{via ? ` · ${via}` : ""}
          </span>
        ) : state === "connecting" ? (
          <span className="rounded bg-overlay px-2 py-0.5 text-[10px] text-chrome-foreground">
            Connecting to live stream…
          </span>
        ) : (
          <span className="pointer-events-auto flex items-center gap-2 rounded bg-overlay px-2 py-0.5 text-[10px] text-chrome-foreground">
            Live unavailable{message ? ` · ${message}` : ""}
            <button
              type="button"
              className="underline"
              onClick={(e) => {
                e.stopPropagation();
                setAttempt((n) => n + 1);
              }}
            >
              <RefreshCw className="inline size-3" /> Retry
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
