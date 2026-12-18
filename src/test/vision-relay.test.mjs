import { describe, expect, it } from "vitest";
import { faceSummary, ffmpegArgs, frameDiff, isHarmlessFfmpegNoise, JpegStreamParser, motionArgs, motionRegion, withinMonitoringHours } from "../../public/relay/vision-relay.mjs";

 describe("Vision Relay", () => {
  it("extracts complete JPEG frames when network chunks split them", () => {
    const parser = new JpegStreamParser();
    const first = Buffer.from([0xff, 0xd8, 1, 2, 0xff, 0xd9]);
    const second = Buffer.from([0xff, 0xd8, 3, 4, 0xff, 0xd9]);
    expect(parser.push(first.subarray(0, 3))).toHaveLength(0);
    expect(parser.push(Buffer.concat([first.subarray(3), second])).map((frame) => frame.length)).toEqual([6, 6]);
  });

  it("captures every 5 seconds and keeps a 60-second static-scene heartbeat", () => {
    const args = ffmpegArgs({ source: "/clips/line-1.mp4", sampling_interval_sec: 5 }, 60);
    expect(args.join(" ")).toContain("fps=1/5");
    expect(args.join(" ")).toContain("gte(t-prev_selected_t,60)");
    expect(args).toContain("/clips/line-1.mp4");
  });

  it("honours plant monitoring hours, including an overnight shift", () => {
    const atNoonUtc = new Date("2026-12-10T12:00:00Z");
    expect(withinMonitoringHours(atNoonUtc, "Asia/Kolkata", "08:00", "18:00")).toBe(true);
    expect(withinMonitoringHours(new Date("2026-12-10T13:00:00Z"), "Asia/Kolkata", "18:00", "06:00")).toBe(true);
    expect(withinMonitoringHours(atNoonUtc, "UTC", "18:00", "06:00")).toBe(false);
  });
  it("watches only a door region and lets the relay pace those pictures", () => {
    const camera = { source: "rtsp://127.0.0.1:8554/cam1", sampling_interval_sec: 5, motion_region: [0.5, 0.25, 0.25, 0.5] };
    expect(motionRegion(camera)).toEqual([0.5, 0.25, 0.25, 0.5]);
    expect(motionRegion({ motion_region: [0.9, 0, 0.5, 0.5] })).toBeNull();
    expect(motionArgs(camera).join(" ")).toContain("crop=iw*0.25:ih*0.5:iw*0.5:ih*0.25");
    expect(ffmpegArgs(camera, 60).join(" ")).not.toContain("select=");
    expect(frameDiff(Buffer.from([0, 10, 20]), Buffer.from([3, 10, 26]))).toBe(3);
  });
  it("hides harmless H.265 start-up noise but keeps real ffmpeg errors, and summarises faces", () => {
    expect(isHarmlessFfmpegNoise("[hevc @ 0x1] Could not find ref with POC 46\r\n[hevc @ 0x1] Error constructing the frame RPS.")).toBe(true);
    expect(isHarmlessFfmpegNoise("rtsp://127.0.0.1:8554/cam1: Connection refused")).toBe(false);
    expect(faceSummary({ checked: true, seen: 2, authorized: ["Shravan"], unknown: 1 })).toBe("2 seen, allowed: Shravan, 1 unknown");
    expect(faceSummary({ checked: false, reason: "no_usable_photo" })).toBe("not checked (no_usable_photo)");
  });
});
