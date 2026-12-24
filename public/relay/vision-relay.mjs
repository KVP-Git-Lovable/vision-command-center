#!/usr/bin/env node
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export class JpegStreamParser {
  constructor() { this.buffer = Buffer.alloc(0); }
  push(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const frames = [];
    while (true) {
      const start = this.buffer.indexOf(Buffer.from([0xff, 0xd8]));
      if (start < 0) { this.buffer = Buffer.alloc(0); return frames; }
      const end = this.buffer.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
      if (end < 0) { this.buffer = this.buffer.subarray(start); return frames; }
      frames.push(this.buffer.subarray(start, end + 2));
      this.buffer = this.buffer.subarray(end + 2);
    }
  }
}

export function minutesInZone(date, timezone) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(date).split(":");
  return Number(parts[0]) * 60 + Number(parts[1]);
}

export function withinMonitoringHours(date, timezone, start = "00:00", end = "23:59") {
  const [sh = 0, sm = 0] = start.split(":").map(Number);
  const [eh = 23, em = 59] = end.split(":").map(Number);
  const minutes = minutesInZone(date, timezone);
  const from = sh * 60 + sm;
  const to = eh * 60 + em;
  return from <= to ? minutes >= from && minutes <= to : minutes >= from || minutes <= to;
}

export function ffmpegArgs(camera, heartbeatSec = 60) {
  const interval = Math.max(5, Number(camera.sampling_interval_sec ?? 5));
  const source = camera.source;
  const fileSource = !/^[a-z][a-z0-9+.-]*:\/\//i.test(source) || source.startsWith("file:");
  const maxWidth = Math.min(3840, Math.max(320, Number(camera.max_width ?? 960)));
  // A camera with a door/motion region hands every second's picture to the relay,
  // which decides itself when to send (see startCamera).
  const filter = motionRegion(camera)
    ? `fps=1,scale='min(${maxWidth},iw)':-2`
    : `fps=1/${interval},scale='min(${maxWidth},iw)':-2,select='isnan(prev_selected_t)+gte(t-prev_selected_t,${Math.max(15, Number(camera.heartbeat_sec ?? heartbeatSec))})+gt(scene,0.008)'`;
  return [
    "-hide_banner", "-loglevel", "error",
    ...(fileSource ? ["-stream_loop", "-1", "-re"] : ["-rtsp_transport", "tcp", "-fflags", "nobuffer"]),
    "-i", source,
    "-an", "-vf", filter,
    "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1",
  ];
}

export const MOTION_SIZE = 48;

/** [x, y, width, height] as fractions of the picture, or null. */
export function motionRegion(camera) {
  const r = camera.motion_region;
  if (!Array.isArray(r) || r.length !== 4) return null;
  const [x, y, w, h] = r.map(Number);
  if (![x, y, w, h].every((n) => Number.isFinite(n) && n >= 0 && n <= 1) || w < 0.02 || h < 0.02 || x + w > 1.001 || y + h > 1.001) return null;
  return [x, y, w, h];
}

export function motionArgs(camera) {
  const [x, y, w, h] = motionRegion(camera);
  const source = camera.source;
  const fileSource = !/^[a-z][a-z0-9+.-]*:\/\//i.test(source) || source.startsWith("file:");
  return [
    "-hide_banner", "-loglevel", "error",
    ...(fileSource ? ["-stream_loop", "-1", "-re"] : ["-rtsp_transport", "tcp", "-fflags", "nobuffer"]),
    "-i", source,
    "-an", "-vf", `fps=4,crop=iw*${w}:ih*${h}:iw*${x}:ih*${y},scale=${MOTION_SIZE}:${MOTION_SIZE},format=gray`,
    "-f", "rawvideo", "pipe:1",
  ];
}

/** Mean absolute difference (0-255) between two grey pictures of the same size. */
export function frameDiff(a, b) {
  let total = 0;
  for (let i = 0; i < a.length; i += 1) total += Math.abs(a[i] - b[i]);
  return total / a.length;
}

function log(value) {
  console.log(JSON.stringify({ at: new Date().toISOString(), ...value }));
}

async function readJson(response) {
  const text = await response.text();
  try { return JSON.parse(text); } catch { return { error: text.slice(0, 200) }; }
}

// Face check: photos of the people allowed at a camera (set in the app under
// Sites & Cameras) are turned into face measurements here, once per photo.
const faceSets = new Map();
const faceCache = new Map();
let faceModule = null;
let sfacePromise = null;

function faceSignature(list) {
  return (list ?? []).map((f) => f.id).sort().join("|");
}

async function prepareFaces(camera, config) {
  const list = Array.isArray(camera.allowed_faces) ? camera.allowed_faces : [];
  const current = faceSets.get(camera.id);
  const signature = faceSignature(list);
  if (!list.length) { faceSets.delete(camera.id); return; }
  if (current && current.signature === signature) return;
  try {
    faceModule ??= await import("./face-check.mjs");
    // The stronger recogniser (SFace) is fetched once, before the models load.
    sfacePromise ??= faceModule.ensureSfaceModel(undefined, log).catch((error) => {
      log({ event: "sface_unavailable", message: error instanceof Error ? error.message : String(error) });
      return false;
    });
    await sfacePromise;
    const engine = await faceModule.loadFaceEngine();
    const people = [];
    for (const face of list) {
      let reference = faceCache.get(face.id);
      if (reference === undefined) {
        const response = await fetch(face.url, { signal: AbortSignal.timeout(30000) });
        if (!response.ok) throw new Error(`Photo of ${face.name} could not be downloaded (${response.status})`);
        reference = await faceModule.referenceFace(engine, Buffer.from(await response.arrayBuffer()));
        faceCache.set(face.id, reference);
        if (!reference) log({ camera: camera.name, event: "face_photo_without_face", person: face.name });
      }
      if (reference) people.push({ name: face.name, descriptor: reference.descriptor, embedding: reference.embedding });
    }
    const sface = people.length > 0 && people.every((p) => p.embedding);
    faceSets.set(camera.id, { signature, people, state: current?.state ?? {}, engine, sface });
    log({ camera: camera.name, event: "face_check_ready", people: people.map((p) => p.name), recogniser: sface ? "sface" : "basic" });
  } catch (error) {
    log({ camera: camera.name, event: "face_check_unavailable", message: error instanceof Error ? error.message : String(error) });
  }
}

async function faceReport(config, camera, jpeg) {
  const set = faceSets.get(camera.id);
  // A camera with photos only for the arrivals log has no face check rule.
  if (!set || camera.face_check === false) return undefined;
  if (!set.people.length) return { checked: false, reason: "no_usable_photo" };
  try {
    const limits = {
      matchDistance: camera.face_match_distance ?? config.faceMatchDistance,
      unknownDistance: camera.face_unknown_distance ?? config.faceUnknownDistance,
      minUnknownFacePx: camera.face_min_px ?? config.faceMinPx,
      minDetectScore: camera.face_detect_score ?? config.faceDetectScore,
    };
    const report = await faceModule.checkPicture(set.engine, jpeg, set.people, set.state, limits);
    if (camera.no_face_alert === false || config.noFaceAlert === false) report.no_face_alert = false;
    if (!set.sizeWarned && report.frame_width && report.frame_width < faceModule.MIN_FACE_PICTURE_WIDTH) {
      set.sizeWarned = true;
      log({ camera: camera.name, event: "face_check_picture_small", width: report.frame_width, height: report.frame_height, hint: "Faces are too small to recognise in this picture. Point this camera at its main (HD) stream and set max_width to 1920." });
    }
    if (report.seen) log({ camera: camera.name, event: "faces", seen: report.seen, allowed: report.authorized, unknown: report.unknown, best: report.best_distance });
    return report;
  } catch (error) {
    log({ camera: camera.name, event: "face_check_error", message: error instanceof Error ? error.message : String(error) });
    return { checked: false, reason: "error" };
  }
}

export function faceSummary(report) {
  if (!report.checked) return `not checked (${report.reason ?? "unknown"})`;
  const parts = [`${report.seen ?? 0} seen`];
  if (report.authorized?.length) parts.push(`allowed: ${report.authorized.join(", ")}`);
  if (report.unknown) parts.push(`${report.unknown} unknown`);
  if (!report.authorized?.length && report.authorized_recently) parts.push(`allowed recently: ${(report.recent_names ?? []).join(", ")}`);
  return parts.join(", ");
}

// H.265 streams print these while ffmpeg joins mid-sequence; they are harmless.
export function isHarmlessFfmpegNoise(message) {
  return message.split(/\r?\n/).every((line) => !line.trim() || /Could not find ref with POC|Error constructing the frame RPS|PPS id out of range|Skipping invalid undecodable NALU/.test(line));
}

export async function sendFrame(config, camera, jpeg, urgent = false, knownFaces = undefined) {
  const faces = knownFaces ?? await faceReport(config, camera, jpeg);
  if (config.dryRun) {
    log({ camera: camera.name, event: "dry_run_frame", bytes: jpeg.length, ...(urgent ? { urgent } : {}), ...(faces ? { faces } : {}) });
    return { disposition: "dry_run" };
  }
  const response = await fetch(`${config.endpoint.replace(/\/$/, "")}/api/public/ingest`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-ingest-secret": config.secret },
    body: JSON.stringify({ cameraId: camera.id, capturedAt: new Date().toISOString(), frame: `data:image/jpeg;base64,${jpeg.toString("base64")}`, ...(urgent ? { urgent: true } : {}), ...(faces ? { faces } : {}) }),
    signal: AbortSignal.timeout(30000),
  });
  const result = await readJson(response);
  if (!response.ok) throw new Error(result.error ?? `Ingest returned ${response.status}`);
  log({ camera: camera.name, event: "frame_checked", disposition: result.disposition, latencyMs: result.latencyMs, ...(urgent ? { trigger: "motion" } : {}), ...(faces ? { faces: faceSummary(faces) } : {}) });
  return result;
}

async function remoteConfiguration(config) {
  if (config.dryRun) return { cameras: [] };
  const response = await fetch(`${config.endpoint.replace(/\/$/, "")}/api/public/relay-config`, {
    headers: { "x-ingest-secret": config.secret },
    signal: AbortSignal.timeout(15000),
  });
  const result = await readJson(response);
  if (!response.ok) throw new Error(result.error ?? `Configuration returned ${response.status}`);
  return result;
}

function validateConfig(config) {
  if (!config || typeof config !== "object") throw new Error("Settings file must contain JSON");
  if (!config.dryRun && (!config.endpoint || !/^[a-f0-9]{64}$/.test(config.secret ?? ""))) {
    throw new Error("Settings need the endpoint and the 64-character site relay key");
  }
  if (!Array.isArray(config.cameras) || !config.cameras.length || config.cameras.length > 100) {
    throw new Error("Settings need between 1 and 100 cameras");
  }
  return config;
}

function startCamera(camera, config, workers) {
  if (!camera.source) {
    log({ camera: camera.name, event: "source_missing", message: "Set source in the local settings file; do not send it to the cloud" });
    return;
  }
  const args = ffmpegArgs(camera, config.heartbeatSec);
  const child = spawn(config.ffmpegPath ?? "ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
  const parser = new JpegStreamParser();
  let pending = null;
  let sending = false;
  let stopped = false;
  const counts = { day: "", frames: 0 };
  // ffmpeg's fps filter can emit back-to-back frames after a stream hiccup;
  // never send the same camera more often than its sampling interval.
  const minGapMs = Math.max(5, Number(camera.sampling_interval_sec ?? 5)) * 1000 * 0.8;
  let lastQueuedAt = 0;
  async function drain() {
    if (sending) return;
    sending = true;
    while (pending) {
      const { frame, urgent, faces } = pending;
      pending = null;
      try { await sendFrame(config, camera, frame, urgent, faces); }
      catch (error) { log({ camera: camera.name, event: "ingest_error", message: error instanceof Error ? error.message : String(error) }); }
    }
    sending = false;
  }
  // Door/motion watch: a second, tiny reader looks only at the region and
  // marks movement; pictures taken during movement are sent at once as urgent.
  const region = motionRegion(camera);
  const threshold = Number(camera.motion_threshold ?? 6);
  const heartbeatMs = Math.max(15, Number(camera.heartbeat_sec ?? config.heartbeatSec ?? 60)) * 1000;
  let lastMotionAt = 0;
  const urgentTimes = [];
  let motionChild = null;
  if (region) {
    motionChild = spawn(config.ffmpegPath ?? "ffmpeg", motionArgs(camera), { stdio: ["ignore", "pipe", "pipe"] });
    const size = MOTION_SIZE * MOTION_SIZE;
    let buffer = Buffer.alloc(0);
    let previous = null;
    motionChild.stdout.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= size) {
        const current = buffer.subarray(0, size);
        buffer = buffer.subarray(size);
        if (previous) {
          const diff = frameDiff(previous, current);
          if (diff >= threshold) {
            if (Date.now() - lastMotionAt > 5000) log({ camera: camera.name, event: "motion", score: Math.round(diff * 10) / 10 });
            lastMotionAt = Date.now();
          }
        }
        previous = Buffer.from(current);
      }
    });
    motionChild.stderr.on("data", () => {});
    motionChild.on("error", (error) => log({ camera: camera.name, event: "motion_process_error", message: error.message }));
    motionChild.on("exit", () => { if (!stopped) child.kill("SIGTERM"); });
  }
  function shouldSend(now) {
    if (!region) return now - lastQueuedAt >= minGapMs ? "normal" : null;
    while (urgentTimes.length && now - urgentTimes[0] > 60000) urgentTimes.shift();
    if (now - lastMotionAt < 4000 && now - lastQueuedAt >= 3000 && urgentTimes.length < 8) {
      urgentTimes.push(now);
      return "urgent";
    }
    return now - lastQueuedAt >= heartbeatMs ? "normal" : null;
  }
  // Face watch: when movement starts at a camera with a face check, look at
  // every picture for a few seconds before deciding, so a face that turns
  // towards the camera a moment later is still caught. The first picture with
  // a face (allowed or not) is sent at once; with no face by the end, the
  // picture taken during the latest movement is sent.
  const faceWaitMs = Math.max(0, Number(camera.face_wait_sec ?? config.faceWaitSec ?? 12)) * 1000;
  let watch = null;
  let watchBusy = false;
  let lastWatchEndAt = 0;
  function queue(frame, urgent, faces) {
    const now = Date.now();
    lastQueuedAt = now;
    if (urgent) urgentTimes.push(now);
    counts.frames += 1;
    pending = { frame, urgent, faces };
    void drain();
  }
  function endWatch(frame, report, reason) {
    log({ camera: camera.name, event: "face_watch_done", reason, seconds: Math.round((Date.now() - watch.start) / 1000) });
    watch = null;
    lastWatchEndAt = Date.now();
    if (frame) queue(frame, true, report);
  }
  async function checkWatchFrame(frame) {
    const report = await faceReport(config, camera, frame);
    if (!watch) return;
    if (report && (report.authorized?.length || report.unknown)) return endWatch(frame, report, report.unknown ? "unknown_face" : "allowed_face");
    if (report?.authorized_recently) return endWatch(frame, report, "allowed_recently");
    if (Date.now() - watch.start >= faceWaitMs) return endWatch(watch.motionFrame ?? frame, report, "no_face");
  }
  // Watchdog: a stream that hangs (for example the local stream server froze)
  // leaves ffmpeg waiting forever; restart the reader when no picture comes.
  let lastDataAt = Date.now();
  const stallMs = region ? 60_000 : Math.max(120_000, 2 * heartbeatMs);
  const watchdog = setInterval(() => {
    if (stopped || Date.now() - lastDataAt < stallMs) return;
    log({ camera: camera.name, event: "source_stalled", seconds: Math.round((Date.now() - lastDataAt) / 1000) });
    lastDataAt = Date.now();
    child.kill("SIGKILL");
  }, 15_000);
  watchdog.unref();
  child.stdout.on("data", (chunk) => {
    lastDataAt = Date.now();
    for (const frame of parser.push(chunk)) {
      if (!withinMonitoringHours(new Date(), config.timezone, camera.monitoring_start, camera.monitoring_end)) continue;
      const now = Date.now();
      if (region && faceWaitMs > 0 && camera.face_check !== false && faceSets.get(camera.id)?.people.length) {
        const moving = now - lastMotionAt < 4000;
        if (!watch && moving && now - lastWatchEndAt > 30000) {
          watch = { start: now, motionFrame: null };
          log({ camera: camera.name, event: "face_watch_started", seconds: faceWaitMs / 1000 });
        }
        if (watch) {
          if (now - lastMotionAt < 1500) watch.motionFrame = Buffer.from(frame);
          if (!watchBusy) {
            watchBusy = true;
            void checkWatchFrame(Buffer.from(frame))
              .catch((error) => log({ camera: camera.name, event: "face_watch_error", message: error instanceof Error ? error.message : String(error) }))
              .finally(() => { watchBusy = false; });
          }
          continue;
        }
      }
      const kind = shouldSend(now);
      if (!kind) continue;
      const day = new Date().toLocaleDateString("en-CA", { timeZone: config.timezone ?? "Asia/Kolkata" });
      if (counts.day !== day) { counts.day = day; counts.frames = 0; }
      if (counts.frames >= Number(camera.daily_check_limit ?? 17280)) {
        if (counts.frames === Number(camera.daily_check_limit ?? 17280)) log({ camera: camera.name, event: "daily_limit_reached" });
        counts.frames += 1;
        continue;
      }
      counts.frames += 1;
      lastQueuedAt = Date.now();
      pending = { frame, urgent: kind === "urgent" };
      void drain();
    }
  });
  child.stderr.on("data", (chunk) => {
    const message = String(chunk).trim();
    if (!isHarmlessFfmpegNoise(message)) log({ camera: camera.name, event: "ffmpeg", message: message.slice(0, 500) });
  });
  child.on("error", (error) => log({ camera: camera.name, event: "process_error", message: error.message }));
  child.on("exit", (code) => {
    clearInterval(watchdog);
    if (stopped) return;
    log({ camera: camera.name, event: "source_stopped", code });
    motionChild?.kill("SIGTERM");
    // If all readers were restarted meanwhile (new settings), this one stays stopped.
    const timer = setTimeout(() => { if (stopped || !workers.has(worker)) return; workers.delete(worker); startCamera(camera, config, workers); }, 5000);
    timer.unref();
  });
  const worker = { stop: () => { stopped = true; clearInterval(watchdog); child.kill("SIGTERM"); motionChild?.kill("SIGTERM"); } };
  workers.add(worker);
  log({ camera: camera.name, event: "source_started", interval: camera.sampling_interval_sec ?? 5, ...(region ? { motion_region: region } : {}) });
}

// Arrivals and exits (face log): a separate reader looks at up to two
// pictures a second, recognises the people in the camera's photo list and
// sends one log entry per pass, with the time and the clearest picture. It
// never calls the AI model, so it costs nothing per picture.
async function postPass(config, camera, pass) {
  const direction = faceModule.passDirection(pass, camera.entry_direction);
  const body = {
    cameraId: camera.id,
    person: pass.person,
    firstSeenAt: new Date(pass.firstSeenAt).toISOString(),
    lastSeenAt: new Date(pass.lastSeenAt).toISOString(),
    direction,
    movement: faceModule.passMovement(pass, camera.entry_direction),
    sightings: pass.sightings,
    distance: Math.round(pass.distance * 1000) / 1000,
  };
  if (config.dryRun) {
    log({ camera: camera.name, event: "dry_run_pass", ...body });
    return;
  }
  const response = await fetch(`${config.endpoint.replace(/\/$/, "")}/api/public/face-log`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-ingest-secret": config.secret },
    body: JSON.stringify({ ...body, snapshot: `data:image/jpeg;base64,${pass.frame.toString("base64")}` }),
    signal: AbortSignal.timeout(30000),
  });
  const result = await readJson(response);
  if (!response.ok) throw new Error(result.error ?? `Face log returned ${response.status}`);
  log({ camera: camera.name, event: "pass_logged", person: body.person, at: body.firstSeenAt, direction: direction ?? "by order" });
}

// A face big enough to recognise that matched nobody is sent to the app as a
// small snap, so someone can tap "This is Shravan" and the snap becomes one of
// his photos, taken from this camera's own angle.
async function postFaceSnap(config, camera, snap, found) {
  if (config.dryRun) {
    log({ camera: camera.name, event: "dry_run_face_snap", face_px: found.face_px, distance: found.distance });
    return;
  }
  const response = await fetch(`${config.endpoint.replace(/\/$/, "")}/api/public/face-snap`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-ingest-secret": config.secret },
    body: JSON.stringify({
      cameraId: camera.id,
      seenAt: new Date().toISOString(),
      facePx: found.face_px,
      nearest: found.name,
      distance: found.distance,
      snapshot: `data:image/jpeg;base64,${Buffer.from(snap).toString("base64")}`,
    }),
    signal: AbortSignal.timeout(30000),
  });
  const result = await readJson(response);
  if (!response.ok) throw new Error(result.error ?? `Face snap returned ${response.status}`);
  log({ camera: camera.name, event: "face_snap_saved", face_px: found.face_px, nearest: found.name, distance: found.distance });
}

/** Part of the picture the arrivals log looks at, [x, y, width, height] as fractions, or null. */
export function faceLogRegion(camera) {
  return motionRegion({ motion_region: camera.face_log_region });
}

export function faceLogArgs(camera) {
  const source = camera.source;
  const fileSource = !/^[a-z][a-z0-9+.-]*:\/\//i.test(source) || source.startsWith("file:");
  const fps = Math.min(5, Math.max(0.2, Number(camera.face_log_fps ?? 2)));
  const maxWidth = Math.min(3840, Math.max(320, Number(camera.max_width ?? 1920)));
  return [
    "-hide_banner", "-loglevel", "error",
    ...(fileSource ? ["-stream_loop", "-1", "-re"] : ["-rtsp_transport", "tcp", "-fflags", "nobuffer"]),
    "-i", source,
    // Skip pictures where nothing changed, but look at least every 5 seconds.
    "-an", "-vf", `fps=${fps},${faceLogRegion(camera) ? `crop=iw*${faceLogRegion(camera)[2]}:ih*${faceLogRegion(camera)[3]}:iw*${faceLogRegion(camera)[0]}:ih*${faceLogRegion(camera)[1]},` : ""}scale='min(${maxWidth},iw)':-2,select='isnan(prev_selected_t)+gte(t-prev_selected_t,5)+gt(scene,0.004)'`,
    "-f", "image2pipe", "-vcodec", "mjpeg", "-q:v", "3", "pipe:1",
  ];
}

function startFaceLog(camera, config, workers) {
  if (!camera.source) return;
  const child = spawn(config.ffmpegPath ?? "ffmpeg", faceLogArgs(camera), { stdio: ["ignore", "pipe", "pipe"] });
  const parser = new JpegStreamParser();
  const tracker = new faceModule.PassTracker(Math.max(5, Number(camera.face_log_gap_sec ?? 30)) * 1000);
  const outbox = [];
  let busy = false;
  let sending = false;
  let stopped = false;
  let warned = false;
  let lastUnmatchedLog = 0;
  let lastSnapAt = 0;
  // face_snap_sec: send a picture of unrecognised faces at most this often.
  // Off unless set (the app no longer keeps them).
  const snapEveryMs = Math.max(0, Number(camera.face_snap_sec ?? 0)) * 1000;
  async function flush() {
    if (sending) return;
    sending = true;
    try {
      while (outbox.length) {
        try { await postPass(config, camera, outbox[0]); outbox.shift(); }
        catch (error) {
          log({ camera: camera.name, event: "face_log_error", message: error instanceof Error ? error.message : String(error), waiting: outbox.length });
          break;
        }
      }
    } finally { sending = false; }
  }
  // A pass needs the person recognised in this many pictures: one lucky
  // match of a stranger's small face is not logged.
  const minSightings = Math.max(1, Number(camera.face_log_min_sightings ?? 2));
  function closePasses() {
    for (const pass of tracker.finished(Date.now())) {
      if (pass.sightings < minSightings) {
        log({ camera: camera.name, event: "pass_ignored", person: pass.person, sightings: pass.sightings, distance: Math.round(pass.distance * 1000) / 1000, reason: `seen in fewer than ${minSightings} pictures` });
        continue;
      }
      outbox.push(pass);
      // Keep at most 50 unsent passes (with pictures) while the internet is down.
      if (outbox.length > 50) outbox.shift();
    }
    void flush();
  }
  let lastDataAt = Date.now();
  const timer = setInterval(() => {
    closePasses();
    // Pictures come at least every 5 s; a minute of silence means the stream hung.
    if (!stopped && Date.now() - lastDataAt > 60_000) {
      log({ camera: camera.name, event: "face_log_source_stalled", seconds: Math.round((Date.now() - lastDataAt) / 1000) });
      lastDataAt = Date.now();
      child.kill("SIGKILL");
    }
  }, 5000);
  child.stdout.on("data", (chunk) => {
    lastDataAt = Date.now();
    for (const frame of parser.push(chunk)) {
      if (busy) continue;
      const set = faceSets.get(camera.id);
      if (!set?.people.length) continue;
      busy = true;
      const jpeg = Buffer.from(frame);
      const now = Date.now();
      // SFace scores differently from the basic recogniser and holds up on smaller faces.
      faceModule.recogniseFaces(set.engine, jpeg, set.people, {
        matchDistance: camera.face_log_distance ?? (set.sface ? 0.55 : 0.5),
        minFacePx: camera.face_log_min_px ?? (set.sface ? 32 : 40),
        margin: camera.face_log_margin ?? (set.sface ? 0.08 : 0.05),
        minDetectScore: camera.face_detect_score ?? config.faceDetectScore,
      })
        .then((found) => {
          if (!warned && found.width && found.width < faceModule.MIN_FACE_PICTURE_WIDTH) {
            warned = true;
            log({ camera: camera.name, event: "face_check_picture_small", width: found.width, height: found.height, hint: "Faces are too small to recognise in this picture. Point this camera at its main (HD) stream and set max_width to 1920." });
          }
          // Faces seen but nobody matched: say how close the nearest match was
          // (at most every 10 s), so a bad photo or a too-small face shows up.
          if (found.seen && !found.people.length && Date.now() - lastUnmatchedLog > 10000) {
            lastUnmatchedLog = Date.now();
            log({ camera: camera.name, event: "face_not_matched", seen: found.seen, nearest: found.closest?.name, distance: found.closest?.distance, face_px: found.closest?.face_px, why: found.closest?.reason });
          }
          const unmatched = found.closest;
          if (snapEveryMs && !found.people.length && unmatched?.box && (unmatched.reason === "too_far" || unmatched.reason === "ambiguous") && Date.now() - lastSnapAt > snapEveryMs) {
            lastSnapAt = Date.now();
            faceModule.cropFace(set.engine, jpeg, unmatched.box)
              .then((snap) => postFaceSnap(config, camera, snap, unmatched))
              .catch((error) => {
                const message = error instanceof Error ? error.message : String(error);
                // The app has not been updated yet: try again in an hour.
                if (/returned 404/.test(message)) lastSnapAt = Date.now() + 3600000;
                log({ camera: camera.name, event: "face_snap_error", message });
              });
          }
          if (found.people.length) {
            const fresh = found.people.filter((p) => !tracker.open.has(p.name));
            if (fresh.length) log({ camera: camera.name, event: "person_seen", people: fresh.map((p) => p.name) });
          }
          tracker.see(now, found.people, jpeg, found.width);
        })
        .catch((error) => log({ camera: camera.name, event: "face_log_error", message: error instanceof Error ? error.message : String(error) }))
        .finally(() => { busy = false; });
    }
  });
  child.stderr.on("data", (chunk) => {
    const message = String(chunk).trim();
    if (!isHarmlessFfmpegNoise(message)) log({ camera: camera.name, event: "ffmpeg", message: message.slice(0, 500) });
  });
  child.on("error", (error) => log({ camera: camera.name, event: "process_error", message: error.message }));
  child.on("exit", (code) => {
    if (stopped) return;
    log({ camera: camera.name, event: "face_log_source_stopped", code });
    const restart = setTimeout(() => { if (stopped || !workers.has(worker)) return; worker.stop(); workers.delete(worker); startFaceLog(camera, config, workers); }, 5000);
    restart.unref();
  });
  const worker = {
    stop: () => {
      stopped = true;
      clearInterval(timer);
      child.kill("SIGTERM");
      // Send passes still open, so a restart does not lose them.
      for (const pass of tracker.finished(Number.POSITIVE_INFINITY)) outbox.push(pass);
      void flush();
    },
  };
  workers.add(worker);
  log({ camera: camera.name, event: "face_log_started", entry_direction: camera.entry_direction ?? "not set (arrivals and exits alternate)", region: faceLogRegion(camera) ?? "whole picture", min_sightings: minSightings });
}

async function main() {
  const path = resolve(process.argv[2] ?? "./vision-relay.json");
  const config = validateConfig(JSON.parse(await readFile(path, "utf8")));
  config.timezone ??= "Asia/Kolkata";
  config.heartbeatSec ??= 60;
  const workers = new Set();
  let stopping = false;
  async function startAll() {
    let remote = { cameras: [] };
    try { remote = await remoteConfiguration(config); }
    catch (error) { log({ event: "config_error", message: error instanceof Error ? error.message : String(error) }); }
    if (remote.timezone) config.timezone = remote.timezone;
    log({ event: "config_loaded", cameras: (remote.cameras ?? []).map((c) => `${c.name}${Array.isArray(c.allowed_faces) ? ` (${c.face_log ? "arrivals log" : "face check"}: ${c.allowed_faces.length} photo${c.allowed_faces.length === 1 ? "" : "s"})` : ""}`) });
    const remoteById = new Map((remote.cameras ?? []).map((camera) => [camera.id, camera]));
    for (const local of config.cameras) {
      const remoteCamera = remoteById.get(local.id);
      if (!config.dryRun && remote.cameras?.length && !remoteCamera) {
        log({ camera: local.name, event: "camera_not_authorized" });
        continue;
      }
      const camera = { ...local, ...remoteCamera, source: local.source, name: local.name };
      local.face_log = Boolean(remoteCamera?.face_log);
      await prepareFaces(camera, config);
      startCamera(camera, config, workers);
      if (camera.face_log) {
        try {
          faceModule ??= await import("./face-check.mjs");
          startFaceLog(camera, config, workers);
          if (!camera.allowed_faces?.length) log({ camera: camera.name, event: "face_log_waiting", message: "Add photos of the people to recognise in the camera's Configure sheet" });
        } catch (error) {
          log({ camera: camera.name, event: "face_log_unavailable", message: `Put face-check.mjs next to vision-relay.mjs and run npm install (${error instanceof Error ? error.message : String(error)})` });
        }
      }
    }
  }
  await startAll();
  // A refresh can take longer than the interval (loading face photos); never run two at once.
  let refreshing = false;
  const refresh = setInterval(async () => {
    if (refreshing) return;
    refreshing = true;
    try {
      const remote = await remoteConfiguration(config);
      const current = new Map((remote.cameras ?? []).map((camera) => [camera.id, camera]));
      const defaults = { sampling_interval_sec: 5, monitoring_start: "00:00", monitoring_end: "23:59", daily_check_limit: 17280 };
      const reasons = [];
      for (const local of config.cameras) {
        const next = current.get(local.id);
        if (!next) continue;
        if (Boolean(next.face_log) !== Boolean(local.face_log)) reasons.push(`${local.name}: face_log`);
        for (const key of Object.keys(defaults)) {
          if (next[key] !== (local[key] ?? defaults[key])) reasons.push(`${local.name}: ${key}`);
        }
      }
      const changed = reasons.length > 0;
      for (const local of config.cameras) {
        const next = current.get(local.id);
        if (next && faceSignature(next.allowed_faces) !== (faceSets.get(local.id)?.signature ?? "")) {
          await prepareFaces({ ...local, ...next, name: local.name }, config);
        }
      }
      if (changed) {
        log({ event: "remote_config_changed", message: "Restarting camera readers with new monitoring settings", changed: reasons });
        for (const worker of workers) worker.stop();
        workers.clear();
        for (const local of config.cameras) Object.assign(local, current.get(local.id) ?? {});
        await startAll();
      }
    } catch (error) { log({ event: "config_refresh_error", message: error instanceof Error ? error.message : String(error) }); }
    finally { refreshing = false; }
  }, Math.max(30, Number(config.configRefreshSec ?? 60)) * 1000);
  const stop = () => {
    if (stopping) return;
    stopping = true;
    clearInterval(refresh);
    for (const worker of workers) worker.stop();
    setTimeout(() => process.exit(0), 500).unref();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
}
