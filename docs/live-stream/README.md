# Live CCTV tile (test build)

One camera tile on **Video Wall** plays a live stream. Every other tile keeps its snapshot, and the Test Console is unchanged.

```
NVR (RTSP, LAN) ──► MediaMTX on the site PC ──► WebRTC (HLS fallback) ──► Video Wall tile
                         │ asks before every viewer
                         └──► /api/public/stream-auth (this app) checks the viewer token
```

## How access works

1. When a signed-in user opens Video Wall, `getLiveStreams` works out which configured cameras they may watch. It uses the same checks as the rest of the app: the user must hold a role in the camera's organization, and `vision_site_access(org, site)` must allow that site, so a site manager only sees their own site. Demo cameras never go live.
2. The tile calls `getStreamToken(cameraId)`, which repeats those checks. It then returns a 5-minute token signed with `STREAM_TOKEN_SECRET` and tied to that camera's MediaMTX path, and writes a `stream_viewed` row to `audit_log` (user, camera, time).
3. MediaMTX sends every read request to `/api/public/stream-auth`. The request is refused unless the token is genuine, unexpired and for that exact path.
4. Publishing to MediaMTX is only allowed from the same PC, or with `MEDIAMTX_PUBLISH_USER` / `MEDIAMTX_PUBLISH_PASS` when those are set.

Note: when you run the app locally, `audit_log` writes need the service-role key, which Lovable keeps in its Secrets. Without it, viewing still works and the server logs "audit log not written".

## Configuration (no secrets in the repo)

| Setting | Where it goes |
|---|---|
| `LIVE_STREAMS`, `MEDIAMTX_WEBRTC_URL`, `MEDIAMTX_HLS_URL`, `STREAM_TOKEN_SECRET` | Local: `.env.local` (copy `docs/live-stream/env.local.example`). Hosted app: Lovable Secrets. |
| NVR IP, NVR view-only user and password | Only on the site PC, as the `MTX_PATHS_NVRCH3_SOURCE` environment variable |
| `docs/live-stream/mediamtx.yml` | Copy next to `mediamtx.exe` on the PC running MediaMTX |

`LIVE_STREAMS` is a stopgap so you can test without a database change. Later, a `stream_path` column on `cameras` replaces it. That column has to be added through Lovable.

## Test plan

### Step 1: looping sample video (all on your laptop)

1. Download MediaMTX for Windows from the official releases page (github.com/bluenviron/mediamtx/releases) and unzip it. Replace its `mediamtx.yml` with `docs/live-stream/mediamtx.yml`.
2. Copy `docs/live-stream/env.local.example` to `.env.local` in the project root. Put the id of one camera from **your own workspace** in `LIVE_STREAMS` (not the Acme demo), with path `test`. Generate `STREAM_TOKEN_SECRET`.
3. Start the app: `npm run dev`. If the port isn't 8080, fix `authHTTPAddress` in `mediamtx.yml`.
4. Start MediaMTX: `.\mediamtx.exe`
5. Publish a looping sample (any MP4) with ffmpeg:
   ```
   ffmpeg -re -stream_loop -1 -i sample.mp4 -c:v libx264 -preset veryfast -tune zerolatency -bf 0 -an -f rtsp rtsp://localhost:8554/test
   ```
6. Sign in and open `/video-wall`. Expected: that tile shows **● LIVE**, the subtitle reads "1 live stream · other tiles show latest sampled frames", and the other tiles are unchanged. Clicking a tile still opens the Test Console.
7. Checks:
   - Signed out, or on the demo workspace: no live tile.
   - A user without access to that site gets no live tile, and a call to `getStreamToken` returns "You do not have access to this camera".
   - Opening `http://localhost:8889/test/` directly in the browser is refused (no token).
   - Stop ffmpeg: the tile falls back to the snapshot with "Live unavailable · Retry".

### Step 2: real channel 3

1. On the NVR, set channel 3's **sub-stream** to **H.264** (not H.265), for example 640×360 or 704×576 at 10–15 fps.
2. On the site PC (outbound internet only is fine), in PowerShell:
   ```
   $env:MTX_PATHS_NVRCH3_SOURCE = "rtsp://NVR_USER:NVR_PASS@NVR_IP:554/Streaming/Channels/302"
   .\mediamtx.exe
   ```
   Use a view-only NVR account. The password lives only in this environment variable on that PC.
3. Change `LIVE_STREAMS` to point the camera at `nvrch3`. To bring more tiles live, map each camera in the app to its channel path, e.g. `{"<camera A id>":"nvrch3","<camera B id>":"nvrch5"}`, and set `MTX_PATHS_NVRCH5_SOURCE` on the site PC. Viewers sign in with their normal app login; the Hikvision login never leaves the site PC.
4. A site that only allows outbound connections can't be reached directly by browsers. For viewing from outside the LAN, run MediaMTX on a small cloud server with a domain and TLS. The site PC then pushes `nvrch3` to it with `MEDIAMTX_PUBLISH_USER` / `MEDIAMTX_PUBLISH_PASS`. Set `MEDIAMTX_WEBRTC_URL` / `MEDIAMTX_HLS_URL` and `authHTTPAddress` to the public addresses.

## Risks and limits

- Browsers play H.264 over WebRTC everywhere. H.265 often fails, so keep the sub-stream on H.264.
- HLS fallback only plays where the browser supports HLS natively (Safari, and recent Chrome and Edge). Others show "Live unavailable".
- The NVR has a limit on simultaneous streams. MediaMTX pulls one copy and shares it with every viewer.
- Watch the site's upload bandwidth (about 0.5–1 Mbps per sub-stream).
- `.env` is committed. Keep these settings in `.env.local` or Lovable Secrets only.
