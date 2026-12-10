import { describe, expect, it } from "vitest";
import { ffmpegArgs, JpegStreamParser, withinMonitoringHours } from "../../public/relay/vision-relay.mjs";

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
});
