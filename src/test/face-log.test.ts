import { describe, expect, it } from "vitest";
import { dayInZone, labelPasses, summarisePeople, type FacePass } from "@/lib/vision/faces";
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

  it("summarises first arrival, last exit and who is still in", () => {
    const people = summarisePeople(
      labelPasses([
        pass("Asha", "2026-12-21T03:30:00Z"),
        pass("Asha", "2026-12-21T12:30:00Z"),
        pass("Ravi", "2026-12-21T04:00:00Z"),
      ]),
    );
    expect(people).toEqual([
      {
        person: "Asha",
        firstIn: "2026-12-21T03:30:00Z",
        lastOut: "2026-12-21T12:30:00Z",
        inside: false,
        passes: 2,
      },
      { person: "Ravi", firstIn: "2026-12-21T04:00:00Z", lastOut: null, inside: true, passes: 1 },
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
