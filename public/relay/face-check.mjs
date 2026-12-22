// Face check for the Vision Relay: compares faces in camera pictures with the
// photos of people allowed in an area (for example a server room).
// Matching runs on this computer: no picture goes to an outside face
// recognition service, and face measurements are never uploaded. Needs `npm install` in the relay folder (pure JavaScript,
// no build tools): @vladmandic/face-api, @tensorflow/tfjs,
// @tensorflow/tfjs-backend-wasm and jpeg-js.
import { createRequire } from "node:module";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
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

/** Loads the face models in this thread. Throws a readable error when packages are missing. */
function loadEngineHere(baseDir = here) {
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
    // Stronger recogniser (SFace), used by the arrivals log when installed.
    let sface = null;
    const sfaceFile = join(baseDir, "models", SFACE_FILE);
    if (existsSync(sfaceFile) && existsSync(join(modules, "onnxruntime-web"))) {
      const ort = require("onnxruntime-web");
      ort.env.logLevel = "error";
      ort.env.wasm.numThreads = 1;
      sface = await ort.InferenceSession.create(sfaceFile);
      sface.ort = ort;
    }
    return { faceapi, jpeg, sface };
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

// Face search takes 1 to 4 seconds of full CPU per picture. Run in the relay's
// main thread, it would stop the relay reading its camera streams for that
// long, and the local stream server then drops all of them at once. So the
// models run in a separate worker thread, and the main thread stays free.
let workerHandle = null;

function startWorker(baseDir) {
  const pending = new Map();
  let nextId = 1;
  const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { faceWorker: true, baseDir } });
  const handle = { pending, dead: false, worker };
  handle.ready = new Promise((resolveReady, rejectReady) => {
    worker.on("message", (message) => {
      if (message.type === "ready") return resolveReady(handle);
      if (message.type === "load_error") return rejectReady(new Error(message.error));
      const job = pending.get(message.id);
      if (!job) return;
      pending.delete(message.id);
      if (message.error) job.reject(new Error(message.error));
      else if (message.crop) job.resolve(Buffer.from(message.crop.buffer, message.crop.byteOffset, message.crop.byteLength));
      else {
        const faces = message.faces;
        faces.width = message.width;
        faces.height = message.height;
        job.resolve(faces);
      }
    });
    const fail = (error) => {
      handle.dead = true;
      rejectReady(error);
      for (const job of pending.values()) job.reject(error);
      pending.clear();
      if (workerHandle === handle) workerHandle = null;
    };
    worker.on("error", fail);
    worker.on("exit", (code) => fail(new Error(`Face worker stopped (code ${code})`)));
  });
  handle.describe = (jpegBytes, minConfidence) => {
    if (handle.dead) return Promise.reject(new Error("Face worker stopped"));
    const id = nextId++;
    const copy = new Uint8Array(jpegBytes);
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ id, jpeg: copy, minConfidence }, [copy.buffer]);
    });
  };
  handle.crop = (jpegBytes, box) => {
    if (handle.dead) return Promise.reject(new Error("Face worker stopped"));
    const id = nextId++;
    const copy = new Uint8Array(jpegBytes);
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ id, op: "crop", jpeg: copy, box }, [copy.buffer]);
    });
  };
  return handle;
}

/** Size of the saved snap of a face (the face fills about half of it). */
export const FACE_SNAP_PX = 320;

/** A JPEG of the face at box with room around it, scaled to FACE_SNAP_PX square. */
export function cropFaceHere(engine, jpegBytes, box) {
  const { jpeg } = engine;
  const image = jpeg.decode(jpegBytes, { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 1024 });
  const side = Math.max(box.w, box.h) * 2.2;
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const x0 = cx - side / 2, y0 = cy - side / 2, step = side / FACE_SNAP_PX;
  const out = Buffer.alloc(FACE_SNAP_PX * FACE_SNAP_PX * 4);
  for (let v = 0; v < FACE_SNAP_PX; v += 1) {
    for (let u = 0; u < FACE_SNAP_PX; u += 1) {
      const x = x0 + (u + 0.5) * step - 0.5, y = y0 + (v + 0.5) * step - 0.5;
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      for (let c = 0; c < 3; c += 1) {
        const at = (xx, yy) => {
          const px = Math.min(image.width - 1, Math.max(0, xx)), py = Math.min(image.height - 1, Math.max(0, yy));
          return image.data[(py * image.width + px) * 3 + c];
        };
        out[(v * FACE_SNAP_PX + u) * 4 + c] = Math.round(at(xi, yi) * (1 - fx) * (1 - fy) + at(xi + 1, yi) * fx * (1 - fy) + at(xi, yi + 1) * (1 - fx) * fy + at(xi + 1, yi + 1) * fx * fy);
      }
      out[(v * FACE_SNAP_PX + u) * 4 + 3] = 255;
    }
  }
  return jpeg.encode({ data: out, width: FACE_SNAP_PX, height: FACE_SNAP_PX }, 90).data;
}

/** cropFaceHere, run in the face worker when there is one. */
export async function cropFace(engine, jpegBytes, box) {
  if (engine?.worker) {
    if (!workerHandle || workerHandle.dead) await loadFaceEngine(engine.baseDir);
    return workerHandle.crop(jpegBytes, box);
  }
  return Buffer.from(cropFaceHere(engine, jpegBytes, box));
}

/**
 * Loads the face models once, in a worker thread, and returns a handle for
 * the other functions here. Throws a readable error when packages are missing.
 */
export async function loadFaceEngine(baseDir = here) {
  if (!existsSync(join(baseDir, "node_modules", "@vladmandic", "face-api", "dist", "face-api.node-wasm.js"))) {
    throw new Error(`Face check packages are not installed. Run "npm install" in ${baseDir}`);
  }
  if (!workerHandle || workerHandle.dead) workerHandle = startWorker(baseDir);
  const handle = workerHandle;
  try {
    await handle.ready;
  } catch (error) {
    if (workerHandle === handle) workerHandle = null;
    throw error;
  }
  return { worker: true, baseDir };
}

async function describeFaces(engine, jpegBytes, minConfidence = MIN_DETECT_SCORE) {
  if (engine?.worker) {
    // A worker that crashed is started again on the next picture.
    if (!workerHandle || workerHandle.dead) await loadFaceEngine(engine.baseDir);
    return workerHandle.describe(jpegBytes, minConfidence);
  }
  return describeFacesHere(engine, jpegBytes, minConfidence);
}

async function describeFacesHere(engine, jpegBytes, minConfidence = MIN_DETECT_SCORE) {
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
          const points = f.landmarks.positions.map((pt) => ({ x: pt.x + r.x, y: pt.y + r.y }));
          const face = { box, width: box.w, score: f.detection.score, descriptor: f.descriptor, points };
          const same = found.findIndex((g) => overlap(g.box, box) > 0.5);
          if (same < 0) found.push(face);
          else if (face.score > found[same].score) found[same] = face;
        }
      } finally {
        if (part !== tensor) part.dispose();
      }
    }
    if (engine.sface) {
      for (const face of found) face.embedding = await sfaceEmbedding(engine.sface, image, face.points);
    }
    for (const face of found) delete face.points;
    found.width = image.width;
    found.height = image.height;
    return found;
  } finally {
    tensor.dispose();
  }
}

// ---- SFace: a stronger face recogniser (ArcFace family, from OpenCV, Apache-2.0) ----
// The model file is downloaded once into models/ next to this file.
export const SFACE_FILE = "sface.onnx";
const SFACE_SHA256 = "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79";
const SFACE_PACKAGE = {
  url: "https://registry.npmjs.org/maystar-facecompare2/-/maystar-facecompare2-0.3.0.tgz",
  sha512: "D1I7GWPaEbTgyyZ+N6ruiSMWg+nZnf6WRdzTb+ZaZPwXScKA3JSA8DFCk17vALhvxkgz2mPWHQJvG5Wb66uogA==",
  path: "package/models/sface.onnx",
};

/** One file out of a .tar archive, or null. */
export function fileFromTar(tar, wanted) {
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    const name = header.subarray(0, 100).toString("utf8").replace(/\0.*$/s, "");
    if (!name) return null;
    const prefix = header.subarray(345, 500).toString("utf8").replace(/\0.*$/s, "");
    const size = parseInt(header.subarray(124, 136).toString("utf8").replace(/\0.*$/s, "").trim() || "0", 8);
    const full = prefix ? `${prefix}/${name}` : name;
    if (full === wanted) return tar.subarray(offset + 512, offset + 512 + size);
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return null;
}

/**
 * Makes sure models/sface.onnx is in the relay folder: downloads the package
 * that carries it from the npm registry once, checks both checksums, and
 * keeps only the model file. Returns true when the model is ready.
 */
export async function ensureSfaceModel(baseDir = here, log = () => {}) {
  const target = join(baseDir, "models", SFACE_FILE);
  if (existsSync(target)) return true;
  if (!existsSync(join(baseDir, "node_modules", "onnxruntime-web"))) return false;
  log({ event: "sface_download", message: "Downloading the face recognition model (about 70 MB, one time only)" });
  const response = await fetch(SFACE_PACKAGE.url, { signal: AbortSignal.timeout(10 * 60 * 1000) });
  if (!response.ok) throw new Error(`Model download failed (${response.status})`);
  const archive = Buffer.from(await response.arrayBuffer());
  if (createHash("sha512").update(archive).digest("base64") !== SFACE_PACKAGE.sha512) throw new Error("Model download is damaged (checksum)");
  const model = fileFromTar(gunzipSync(archive), SFACE_PACKAGE.path);
  if (!model || createHash("sha256").update(model).digest("hex") !== SFACE_SHA256) throw new Error("Model file not found or damaged");
  mkdirSync(join(baseDir, "models"), { recursive: true });
  writeFileSync(`${target}.part`, model);
  renameSync(`${target}.part`, target);
  log({ event: "sface_ready", message: "Face recognition model saved" });
  return true;
}

/** Where the five face points sit in a 112 x 112 aligned face (ArcFace layout). */
const ALIGN_TEMPLATE = [
  [38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041],
];

/** Eye centres, nose tip and mouth corners from the 68 landmarks. */
export function fivePoints(points) {
  const mean = (from, to) => {
    let x = 0, y = 0;
    for (let i = from; i <= to; i += 1) { x += points[i].x; y += points[i].y; }
    const n = to - from + 1;
    return [x / n, y / n];
  };
  return [mean(36, 41), mean(42, 47), [points[30].x, points[30].y], [points[48].x, points[48].y], [points[54].x, points[54].y]];
}

/** Least-squares rotation + scale + shift that maps src points onto dst points. */
export function similarityTransform(src, dst) {
  const n = src.length;
  let sx = 0, sy = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i += 1) { sx += src[i][0]; sy += src[i][1]; dx += dst[i][0]; dy += dst[i][1]; }
  sx /= n; sy /= n; dx /= n; dy /= n;
  let num1 = 0, num2 = 0, den = 0;
  for (let i = 0; i < n; i += 1) {
    const x = src[i][0] - sx, y = src[i][1] - sy, u = dst[i][0] - dx, v = dst[i][1] - dy;
    num1 += x * u + y * v;
    num2 += x * v - y * u;
    den += x * x + y * y;
  }
  const a = num1 / den, b = num2 / den;
  return { a, b, tx: dx - (a * sx - b * sy), ty: dy - (b * sx + a * sy) };
}

/** The face cut out, straightened and scaled to 112 x 112, as RGB planes (0-255). */
export function alignFace(image, points5) {
  const { a, b, tx, ty } = similarityTransform(points5, ALIGN_TEMPLATE);
  const k = 1 / (a * a + b * b);
  const { width, height, data } = image;
  const out = new Float32Array(3 * 112 * 112);
  const plane = 112 * 112;
  for (let v = 0; v < 112; v += 1) {
    for (let u = 0; u < 112; u += 1) {
      const px = u - tx, py = v - ty;
      const x = k * (a * px + b * py);
      const y = k * (-b * px + a * py);
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      for (let c = 0; c < 3; c += 1) {
        const at = (xx, yy) => {
          const cx = Math.min(width - 1, Math.max(0, xx)), cy = Math.min(height - 1, Math.max(0, yy));
          return data[(cy * width + cx) * 3 + c];
        };
        const value = at(x0, y0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0) * fx * (1 - fy)
          + at(x0, y0 + 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1) * fx * fy;
        out[c * plane + v * 112 + u] = value;
      }
    }
  }
  return out;
}

async function sfaceEmbedding(session, image, points) {
  const input = new session.ort.Tensor("float32", alignFace(image, fivePoints(points)), [1, 3, 112, 112]);
  const output = await session.run({ [session.inputNames[0]]: input });
  const vector = Float32Array.from(output[session.outputNames[0]].data);
  let norm = 0;
  for (const value of vector) norm += value * value;
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < vector.length; i += 1) vector[i] /= norm;
  return vector;
}

/**
 * How different two faces are: with SFace on both, 1 - cosine similarity
 * (0 same, about 0.6 and above different people); otherwise the older
 * descriptor distance.
 */
export function faceDistance(face, person) {
  if (face.embedding && person.embedding) {
    let dot = 0;
    for (let i = 0; i < face.embedding.length; i += 1) dot += face.embedding[i] * person.embedding[i];
    return 1 - dot;
  }
  return distance(face.descriptor, person.descriptor);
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
  return (await referenceFace(engine, jpegBytes))?.descriptor ?? null;
}

/** The largest face in a reference photo: { descriptor, embedding (SFace, if installed) }, or null. */
export async function referenceFace(engine, jpegBytes) {
  const faces = await describeFaces(engine, jpegBytes);
  if (!faces.length) return null;
  const face = faces.reduce((a, b) => (b.width > a.width ? b : a));
  return { descriptor: face.descriptor, embedding: face.embedding ?? null };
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

/**
 * Recognises the known people in one camera picture: one entry per person,
 * with where the face is. Faces that match nobody are left out.
 */
export async function recogniseFaces(engine, jpegBytes, people, limits = {}) {
  const match = limits.matchDistance ?? MATCH_DISTANCE;
  const minPx = limits.minFacePx ?? 0;
  const margin = limits.margin ?? 0;
  const faces = await describeFaces(engine, jpegBytes, limits.minDetectScore ?? MIN_DETECT_SCORE);
  const byName = new Map();
  let closest = null;
  for (const face of faces) {
    // Nearest distance per person (several photos of one person count once).
    const perPerson = new Map();
    for (const person of people) {
      const d = faceDistance(face, person);
      if (!perPerson.has(person.name) || d < perPerson.get(person.name)) perPerson.set(person.name, d);
    }
    const ranked = [...perPerson].sort((a, b) => a[1] - b[1]);
    const nearest = ranked.length ? { name: ranked[0][0], distance: ranked[0][1] } : null;
    const runnerUp = ranked.length > 1 ? ranked[1][1] : Infinity;
    const reason = !nearest
      ? "no_people"
      : face.width < minPx
        ? "too_small"
        : nearest.distance > match
          ? "too_far"
          : runnerUp - nearest.distance < margin
            ? "ambiguous"
            : null;
    if (nearest && (!closest || nearest.distance < closest.distance)) {
      closest = { name: nearest.name, distance: Math.round(nearest.distance * 1000) / 1000, face_px: Math.round(face.width), reason, box: face.box };
    }
    // A small face, or one about as close to two people, is not trusted.
    if (reason) continue;
    const current = byName.get(nearest.name);
    if (!current || nearest.distance < current.distance) {
      byName.set(nearest.name, { name: nearest.name, distance: nearest.distance, box: face.box });
    }
  }
  return { people: [...byName.values()], seen: faces.length, closest, width: faces.width, height: faces.height };
}

/** A person not seen for this long has finished passing the camera. */
export const PASS_GAP_MS = 30 * 1000;

const DIRECTIONS = ["towards_camera", "away_from_camera", "left_to_right", "right_to_left"];

/**
 * Which way a person moved during a pass, from where their face was first and
 * last seen: "towards_camera" (face grew), "away_from_camera", "left_to_right"
 * or "right_to_left"; null when the movement is too small to tell.
 * Sideways movement wins when the setting asks for a sideways direction.
 */
export function passMovement(pass, entryDirection) {
  if (!pass.firstBox || !pass.lastBox || pass.sightings < 2) return null;
  const sideways = entryDirection === "left_to_right" || entryDirection === "right_to_left";
  if (sideways) {
    const width = pass.frameWidth || 1;
    const dx = (pass.lastBox.x + pass.lastBox.w / 2 - (pass.firstBox.x + pass.firstBox.w / 2)) / width;
    if (dx >= 0.08) return "left_to_right";
    if (dx <= -0.08) return "right_to_left";
    return null;
  }
  const growth = pass.lastBox.w / Math.max(1, pass.firstBox.w);
  if (growth >= 1.15) return "towards_camera";
  if (growth <= 1 / 1.15) return "away_from_camera";
  return null;
}

const OPPOSITE = {
  towards_camera: "away_from_camera",
  away_from_camera: "towards_camera",
  left_to_right: "right_to_left",
  right_to_left: "left_to_right",
};

/** "in", "out" or null, given the camera's entry_direction setting. */
export function passDirection(pass, entryDirection) {
  if (!DIRECTIONS.includes(entryDirection)) return null;
  const movement = passMovement(pass, entryDirection);
  if (movement === entryDirection) return "in";
  if (movement === OPPOSITE[entryDirection]) return "out";
  return null;
}

/**
 * Turns per-picture recognitions into passes: a pass starts when a person is
 * first recognised and ends once they have not been seen for gapMs.
 */
export class PassTracker {
  constructor(gapMs = PASS_GAP_MS) {
    this.gapMs = gapMs;
    this.open = new Map();
  }

  /** Records the people recognised in one picture taken at `now`. */
  see(now, recognised, frame, frameWidth) {
    for (const person of recognised) {
      const pass = this.open.get(person.name);
      if (!pass) {
        this.open.set(person.name, {
          person: person.name,
          firstSeenAt: now,
          lastSeenAt: now,
          firstBox: person.box,
          lastBox: person.box,
          sightings: 1,
          frameWidth,
          distance: person.distance,
          frame,
        });
        continue;
      }
      pass.lastSeenAt = now;
      pass.lastBox = person.box;
      pass.sightings += 1;
      // Keep the clearest picture of the person for the log.
      if (person.distance < pass.distance) {
        pass.distance = person.distance;
        pass.frame = frame;
      }
    }
  }

  /** Passes that have ended by `now`, removed from the tracker. */
  finished(now) {
    const done = [];
    for (const [name, pass] of this.open) {
      if (now - pass.lastSeenAt >= this.gapMs) {
        done.push(pass);
        this.open.delete(name);
      }
    }
    return done;
  }
}

// Worker thread side: load the models once, then describe faces on request.
if (!isMainThread && workerData?.faceWorker) {
  loadEngineHere(workerData.baseDir)
    .then((engine) => {
      // One picture at a time: requests from several cameras queue here.
      let queue = Promise.resolve();
      parentPort.on("message", (message) => { queue = queue.then(() => handle(message)); });
      async function handle({ id, op, jpeg, minConfidence, box }) {
        try {
          if (op === "crop") {
            const crop = new Uint8Array(cropFaceHere(engine, Buffer.from(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength), box));
            parentPort.postMessage({ id, crop }, [crop.buffer]);
            return;
          }
          const faces = await describeFacesHere(engine, Buffer.from(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength), minConfidence);
          parentPort.postMessage({
            id,
            faces: faces.map((f) => ({ box: f.box, width: f.width, score: f.score, descriptor: f.descriptor, embedding: f.embedding })),
            width: faces.width,
            height: faces.height,
          });
        } catch (error) {
          parentPort.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
        }
      }
      parentPort.postMessage({ type: "ready" });
    })
    .catch((error) => parentPort.postMessage({ type: "load_error", error: error instanceof Error ? error.message : String(error) }));
}
