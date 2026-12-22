import { describe, expect, it } from "vitest";
import { dayInZone, labelPasses, type FacePass } from "@/lib/vision/faces";
// @ts-expect-error plain JavaScript relay module
import { PassTracker, passDirection } from "../../public/relay/face-check.mjs";

const pass = (person: string, at: string, direction: "in" | "out" | null = null): FacePass => ({
  id: `${person}-${at}`,
  person,
  cameraId: "cam",
  at,
  lastSeenAt: at,
  direction,
});

describe("arrivals and exits", () => {
  it("alternates arrived and left per person when no direction was seen", () => {
    const labelled = labelPasses([
      pass("Asha", "2026-12-21T03:30:00Z"),
      pass("Ravi", "2026-12-21T03:35:00Z"),
      pass("Asha", "2026-12-21T07:00:00Z"),
      pass("Asha", "2026-12-21T07:40:00Z"),
    ]);
    expect(labelled.map((p) => `${p.person}:${p.label}`)).toEqual([
      "Asha:in",
      "Ravi:in",
      "Asha:out",
      "Asha:in",
    ]);
    expect(labelled.every((p) => p.guessed)).toBe(true);
  });

  it("uses the seen direction and continues alternating from it", () => {
    const labelled = labelPasses([
      pass("Asha", "2026-12-21T03:30:00Z", "out"),
      pass("Asha", "2026-12-21T04:00:00Z"),
    ]);
    expect(labelled.map((p) => [p.label, p.guessed])).toEqual([
      ["out", false],
      ["in", true],
    ]);
  });

  it("uses the site's calendar day", () => {
    expect(dayInZone("2026-12-20T19:00:00Z", "Asia/Kolkata")).toBe("2026-12-21");
  });

  it("groups sightings into one pass until the person is gone for the gap", () => {
    const tracker = new PassTracker(30_000);
    const frame = Buffer.from("x");
    tracker.see(
      0,
      [{ name: "Asha", distance: 0.5, box: { x: 100, y: 100, w: 60, h: 60 } }],
      frame,
      1920,
    );
    tracker.see(
      2_000,
      [{ name: "Asha", distance: 0.4, box: { x: 110, y: 100, w: 90, h: 90 } }],
      frame,
      1920,
    );
    expect(tracker.finished(20_000)).toEqual([]);
    const [done] = tracker.finished(32_000);
    expect(done).toMatchObject({
      person: "Asha",
      firstSeenAt: 0,
      lastSeenAt: 2_000,
      sightings: 2,
      distance: 0.4,
    });
    expect(passDirection(done, "towards_camera")).toBe("in");
    expect(passDirection(done, "away_from_camera")).toBe("out");
    expect(passDirection(done, undefined)).toBeNull();
    expect(passDirection(done, "left_to_right")).toBeNull();
  });
});

describe("arrivals log reader", () => {
  it("crops to the walkway region before scaling", async () => {
    // @ts-expect-error plain JavaScript relay module
    const { faceLogArgs } = await import("../../public/relay/vision-relay.mjs");
    const args: string[] = faceLogArgs({
      source: "rtsp://127.0.0.1:8554/cam3hd",
      face_log_region: [0.3, 0, 0.7, 1],
      max_width: 3840,
    });
    expect(args[args.indexOf("-vf") + 1]).toContain(
      "crop=iw*0.7:ih*1:iw*0.3:ih*0,scale='min(3840,iw)'",
    );
    const whole: string[] = faceLogArgs({ source: "rtsp://x/y" });
    expect(whole[whole.indexOf("-vf") + 1]).not.toContain("crop=");
  });
});

describe("stronger recogniser helpers", () => {
  it("finds the five-point transform for a scaled and shifted face", async () => {
    // @ts-expect-error plain JavaScript relay module
    const { similarityTransform } = await import("../../public/relay/face-check.mjs");
    const dst = [
      [38, 51],
      [73, 51],
      [56, 71],
      [41, 92],
      [70, 92],
    ];
    const src = dst.map(([x = 0, y = 0]) => [x / 2 + 10, y / 2 + 5]);
    const t = similarityTransform(src, dst);
    expect(t.a).toBeCloseTo(2, 5);
    expect(t.b).toBeCloseTo(0, 5);
    expect(t.tx).toBeCloseTo(-20, 4);
    expect(t.ty).toBeCloseTo(-10, 4);
  });

  it("reads one file out of a tar archive", async () => {
    // @ts-expect-error plain JavaScript relay module
    const { fileFromTar } = await import("../../public/relay/face-check.mjs");
    const header = Buffer.alloc(512);
    header.write("package/models/sface.onnx", 0);
    header.write("00000000005\0", 124);
    const tar = Buffer.concat([
      header,
      Buffer.from("hello"),
      Buffer.alloc(507),
      Buffer.alloc(1024),
    ]);
    expect(fileFromTar(tar, "package/models/sface.onnx")?.toString()).toBe("hello");
    expect(fileFromTar(tar, "other")).toBeNull();
  });
});

describe("face snaps", () => {
  it("round-trips the time and face size in the file name", async () => {
    const { faceSnapFileName, faceSnapFromFileName } = await import("@/lib/vision/faces");
    const at = Date.parse("2026-12-22T04:27:54.000Z");
    const name = faceSnapFileName(at, 33.4);
    expect(name).toBe(`${at}__33.jpg`);
    expect(faceSnapFromFileName(name)).toEqual({ seenAt: "2026-12-22T04:27:54.000Z", facePx: 33 });
    expect(faceSnapFromFileName("abc__Ansel.jpg")).toBeNull();
  });
});
