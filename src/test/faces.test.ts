import { describe, expect, it } from "vitest";
import { faceFileName, faceFromFileName, faceOutcome } from "@/lib/vision/faces";
import { ruleDescription } from "@/lib/vision/rules";
// @ts-expect-error plain JavaScript relay module
import { classifyFaces, detectionRegions } from "../../public/relay/face-check.mjs";

describe("face check", () => {
  it("keeps the person's name in the photo file name", () => {
    const file = faceFileName("1b6cdeab-0000-4000-8000-000000000001", "Suyog H.");
    expect(file).toBe("1b6cdeab-0000-4000-8000-000000000001__Suyog_H..jpg");
    expect(faceFromFileName(file)).toEqual({
      id: "1b6cdeab-0000-4000-8000-000000000001",
      name: "Suyog H.",
    });
    expect(faceFromFileName("latest.jpg")).toBeNull();
  });

  it("stays quiet only when an allowed person is recognised and no stranger is visible", () => {
    expect(faceOutcome({ checked: true, seen: 1, authorized: ["Suyog"], unknown: 0 }).state).toBe(
      "allowed",
    );
    expect(
      faceOutcome({
        checked: true,
        seen: 0,
        authorized: [],
        unknown: 0,
        authorized_recently: true,
        recent_names: ["Suyog"],
      }).state,
    ).toBe("allowed");
    expect(faceOutcome({ checked: true, seen: 2, authorized: ["Suyog"], unknown: 1 }).state).toBe(
      "stranger",
    );
    expect(faceOutcome({ checked: true, seen: 0, authorized: [], unknown: 0 }).state).toBe(
      "unverified",
    );
    expect(faceOutcome({ checked: false, reason: "error" }).state).toBe("unverified");
    expect(faceOutcome(undefined).state).toBe("unverified");
  });

  it("stays quiet without a clear face when the camera alerts only on strangers", () => {
    const quiet = faceOutcome({ checked: true, seen: 0, no_face_alert: false });
    expect(quiet.state).toBe("quiet");
    expect(faceOutcome({ checked: true, seen: 1, unknown: 1, no_face_alert: false }).state).toBe(
      "stranger",
    );
    expect(faceOutcome({ checked: true, seen: 0, frame_width: 640 }).note).toContain(
      "main (HD) stream",
    );
    expect(faceOutcome({ checked: true, seen: 0, frame_width: 1920 }).note).not.toContain("HD");
  });

  it("sorts faces into allowed, unknown and too-unclear", () => {
    const allowed = { name: "Suyog", descriptor: [0, 0, 0] };
    const result = classifyFaces(
      [
        { width: 90, descriptor: [0.3, 0, 0] },
        { width: 90, descriptor: [0.9, 0, 0] },
        { width: 30, descriptor: [0.9, 0, 0] },
        { width: 90, descriptor: [0.6, 0, 0] },
      ],
      [allowed],
    );
    expect(result).toMatchObject({
      seen: 4,
      authorized: ["Suyog"],
      unknown: 1,
      unsure: 2,
      best_distance: 0.3,
    });
  });

  it("never calls a faint face a stranger", () => {
    const allowed = { name: "Suyog", descriptor: [0, 0, 0] };
    const faint = classifyFaces([{ width: 90, score: 0.4, descriptor: [0.9, 0, 0] }], [allowed]);
    expect(faint).toMatchObject({ unknown: 0, unsure: 1 });
    const faintMatch = classifyFaces(
      [{ width: 40, score: 0.4, descriptor: [0.2, 0, 0] }],
      [allowed],
    );
    expect(faintMatch.authorized).toEqual(["Suyog"]);
  });

  it("searches large CCTV pictures in overlapping parts so small faces are found", () => {
    expect(detectionRegions(640, 360)).toHaveLength(1);
    const regions = detectionRegions(1920, 1080);
    expect(regions).toHaveLength(5);
    expect(regions[4]).toEqual({ x: 768, y: 432, w: 1152, h: 648 });
  });

  it("asks the AI model about presence only, never identity", () => {
    expect(ruleDescription({ primitive: "face_allowlist", description: "Server room" })).toContain(
      "never judge identity",
    );
    expect(ruleDescription({ primitive: "person", description: "Server room" })).toBe(
      "Server room",
    );
  });
});
