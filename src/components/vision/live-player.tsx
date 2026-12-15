import { useEffect, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { getPublicStreamToken, getStreamToken } from "@/lib/vision/stream";
import { fetchIceServers } from "@/lib/vision/ice-servers";

type State = "connecting" | "live" | "error";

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

  useEffect(() => {
    let cancelled = false;
    const videoEl = video.current;
    let pc: RTCPeerConnection | null = null;
    let sessionUrl: string | null = null;
    let sessionToken = "";
    let failTimer: number | undefined;

    const fail = (reason: string) => {
      if (cancelled) return;
      setMessage(reason);
      setState("error");
    };

    async function tryHls(hlsUrl: string | null, reason: string) {
      const el = video.current;
      if (!hlsUrl || !el || !el.canPlayType("application/vnd.apple.mpegurl")) return fail(reason);
      el.srcObject = null;
      el.src = hlsUrl;
      el.onerror = () => fail("HLS playback failed");
      try {
        await el.play();
        if (!cancelled) setState("live");
      } catch {
        fail("HLS playback failed");
      }
    }

    async function start() {
      setState("connecting");
      setMessage("");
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
            setState("live");
          }
          if (pc.connectionState === "failed")
            void tryHls(access.hlsUrl, "WebRTC connection failed");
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
          if (pc?.connectionState !== "connected") void tryHls(access.hlsUrl, "No video received");
        }, 10000);
      } catch (e) {
        pc?.close();
        pc = null;
        await tryHls(access.hlsUrl, e instanceof Error ? e.message : "WebRTC failed");
      }
    }

    void start();
    return () => {
      cancelled = true;
      window.clearTimeout(failTimer);
      pc?.close();
      if (sessionUrl)
        void fetch(sessionUrl, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${sessionToken}` },
        }).catch(() => undefined);
      if (videoEl) {
        videoEl.pause();
        videoEl.srcObject = null;
        videoEl.removeAttribute("src");
      }
    };
  }, [cameraId, attempt, publicAccess]);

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
            ● LIVE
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
