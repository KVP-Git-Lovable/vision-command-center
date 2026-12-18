// Face check for the Vision Relay: compares faces in camera pictures with the
// photos of people allowed in an area (for example a server room).
// Matching runs on this computer: no picture goes to an outside face
// recognition service, and face measurements are never uploaded. Needs `npm install` in the relay folder (pure JavaScript,
// no build tools): @vladmandic/face-api, @tensorflow/tfjs,
// @tensorflow/tfjs-backend-wasm and jpeg-js.
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/** Face distance at or below which two faces are taken as the same person. */
export const MATCH_DISTANCE = 0.55;
/** Face distance at or above which a face is taken as someone else. */
export const UNKNOWN_DISTANCE = 0.65;
/** Faces narrower than this (in pixels) are too small to call "unknown". */
export const MIN_UNKNOWN_FACE_PX = 56;
/** An allowed person recognised this recently still counts as present. */
export const AUTHORIZED_HOLD_MS = 3 * 60 * 1000;
/** Faces found with less certainty than this are ignored (side views and far faces score low). */
export const MIN_DETECT_SCORE = 0.35;
/** A face counts as a stranger only when the detector is at least this sure it is a face. */
export const MIN_UNKNOWN_SCORE = 0.5;
/** Pictures narrower than this rarely show a face big enough to recognise. */
export const MIN_FACE_PICTURE_WIDTH = 1280;

function contentType(url) {
  if (url.endsWith(".json")) return "application/json";
  if (url.endsWith(".wasm")) return "application/wasm";
  return "application/octet-stream";
}

// TensorFlow.js loads its model and wasm files with fetch(); Node's fetch
// cannot read file:// addresses, so serve those from disk.
function allowFileFetch() {
  if (globalThis.__visionFileFetch) return;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input?.url ?? input);
    if (url.startsWith("file:")) {
      return new Response(readFileSync(fileURLToPath(url)), {
        status: 200,
        headers: { "content-type": contentType(url) },
      });
    }
    return original(input, init);
  };
  globalThis.__visionFileFetch = true;
}

let enginePromise = null;

/** Loads the face models once. Throws a readable error when packages are missing. */
export function loadFaceEngine(baseDir = here) {
  enginePromise ??= (async () => {
    const modules = join(baseDir, "node_modules");
    const faceApiFile = join(modules, "@vladmandic", "face-api", "dist", "face-api.node-wasm.js");
    if (!existsSync(faceApiFile)) {
      throw new Error(`Face check packages are not installed. Run "npm install" in ${baseDir}`);
    }
    allowFileFetch();
    const require = createRequire(join(baseDir, "package.json"));
    const wasm = require("@tensorflow/tfjs-backend-wasm");
    wasm.setWasmPaths(pathToFileURL(join(modules, "@tensorflow", "tfjs-backend-wasm", "dist")).href + "/");
    const faceapi = require(faceApiFile);
    const jpeg = require("jpeg-js");
    await faceapi.tf.setBackend("wasm");
    await faceapi.tf.ready();
    const models = pathToFileURL(join(modules, "@vladmandic", "face-api", "model")).href;
    await faceapi.nets.ssdMobilenetv1.loadFromUri(models);
    await faceapi.nets.faceLandmark68Net.loadFromUri(models);
    await faceapi.nets.faceRecognitionNet.loadFromUri(models);
    return { faceapi, jpeg };
  })();
  enginePromise.catch(() => { enginePromise = null; });
  return enginePromise;
}

/** Full picture plus overlapping quarter tiles, so small CCTV faces are still found. */
export function detectionRegions(width, height) {
  const regions = [{ x: 0, y: 0, w: width, h: height }];
  if (Math.max(width, height) <= 900) return regions;
  const w = Math.round(width * 0.6);
  const h = Math.round(height * 0.6);
  for (const x of [0, width - w]) for (const y of [0, height - h]) regions.push({ x, y, w, h });
  return regions;
}

function overlap(a, b) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = x * y;
  return inter / Math.min(a.w * a.h, b.w * b.h);
}

async function describeFaces(engine, jpegBytes, minConfidence = MIN_DETECT_SCORE) {
  const { faceapi, jpeg } = engine;
  const image = jpeg.decode(jpegBytes, { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 1024 });
  const tensor = faceapi.tf.tensor3d(image.data, [image.height, image.width, 3], "int32");
  const found = [];
  try {
    for (const r of detectionRegions(image.width, image.height)) {
      const part = r.x === 0 && r.y === 0 && r.w === image.width && r.h === image.height
        ? tensor
        : faceapi.tf.slice(tensor, [r.y, r.x, 0], [r.h, r.w, 3]);
      try {
        const faces = await faceapi
          .detectAllFaces(part, new faceapi.SsdMobilenetv1Options({ minConfidence, maxResults: 10 }))
          .withFaceLandmarks()
          .withFaceDescriptors();
        for (const f of faces) {
          const box = { x: f.detection.box.x + r.x, y: f.detection.box.y + r.y, w: f.detection.box.width, h: f.detection.box.height };
          const face = { box, width: box.w, score: f.detection.score, descriptor: f.descriptor };
          const same = found.findIndex((g) => overlap(g.box, box) > 0.5);
          if (same < 0) found.push(face);
          else if (face.score > found[same].score) found[same] = face;
        }
      } finally {
        if (part !== tensor) part.dispose();
      }
    }
    found.width = image.width;
    found.height = image.height;
    return found;
  } finally {
    tensor.dispose();
  }
}

export function distance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum);
}

/**
 * Sorts the faces found in one picture against the allowed people.
 * faces: [{ width, descriptor }], people: [{ name, descriptor }].
 */
export function classifyFaces(faces, people, limits = {}) {
  const match = limits.matchDistance ?? MATCH_DISTANCE;
  const unknownAt = limits.unknownDistance ?? UNKNOWN_DISTANCE;
  const minWidth = limits.minUnknownFacePx ?? MIN_UNKNOWN_FACE_PX;
  const minUnknownScore = limits.minUnknownScore ?? MIN_UNKNOWN_SCORE;
  const authorized = new Set();
  let unknown = 0;
  let unsure = 0;
  let best = null;
  for (const face of faces) {
    let nearest = null;
    for (const person of people) {
      const d = distance(face.descriptor, person.descriptor);
      if (!nearest || d < nearest.distance) nearest = { name: person.name, distance: d };
    }
    if (nearest && (!best || nearest.distance < best)) best = nearest.distance;
    if (nearest && nearest.distance <= match) authorized.add(nearest.name);
    // A faint detection (side view, far away) may confirm an allowed person but
    // is never enough on its own to call someone a stranger.
    else if ((!nearest || nearest.distance >= unknownAt) && face.width >= minWidth && (face.score ?? 1) >= minUnknownScore) unknown += 1;
    else unsure += 1;
  }
  return {
    seen: faces.length,
    authorized: [...authorized],
    unknown,
    unsure,
    best_distance: best === null ? null : Math.round(best * 1000) / 1000,
  };
}

/** The face descriptor of the largest face in a reference photo, or null. */
export async function referenceDescriptor(engine, jpegBytes) {
  const faces = await describeFaces(engine, jpegBytes);
  if (!faces.length) return null;
  return faces.reduce((a, b) => (b.width > a.width ? b : a)).descriptor;
}

/** Checks one camera picture. state keeps when an allowed person was last seen. */
export async function checkPicture(engine, jpegBytes, people, state, limits = {}, now = Date.now()) {
  const faces = await describeFaces(engine, jpegBytes, limits.minDetectScore ?? MIN_DETECT_SCORE);
  const result = classifyFaces(faces, people, limits);
  if (result.authorized.length) {
    state.lastAuthorizedAt = now;
    state.lastAuthorized = result.authorized;
  }
  const holdMs = limits.authorizedHoldMs ?? AUTHORIZED_HOLD_MS;
  const recently = state.lastAuthorizedAt !== undefined && now - state.lastAuthorizedAt <= holdMs;
  return {
    checked: true,
    ...result,
    authorized_recently: recently,
    recent_names: recently ? state.lastAuthorized ?? [] : [],
    frame_width: faces.width,
    frame_height: faces.height,
  };
}
