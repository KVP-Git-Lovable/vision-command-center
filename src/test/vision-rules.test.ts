import { describe, it, expect } from "vitest";
import { cameraHealth, disposition, riskScore, scheduleActive, type Verdict } from "@/lib/vision/rules";
const verdict: Verdict = {
  reasoning: "No helmet visible",
  incident_detected: true,
  matched_detection: "ppe",
  severity: "high",
  people_count: 1,
  confidence: 0.8,
  summary: "Helmet missing",
  recommended_action: "Check PPE",
};
const detection = {
  mode: "live",
  confidence_alert: 0.8,
  confidence_log: 0.6,
  temporal_confirmation: true,
  minimum_duration_sec: 0,
};
describe("Vision framework requirements", () => {
  it("alerts at exactly 0.80 after 2-of-3 confirmation", () =>
    expect(disposition(verdict, detection, [{ verdict, at: 900 }], 1000)).toBe("alert"));
  it("logs 0.60 quietly", () =>
    expect(disposition({ ...verdict, confidence: 0.6 }, detection, [], 1000)).toBe("quiet"));
  it("logs 0.79 quietly rather than raising a live alert", () =>
    expect(
      disposition({ ...verdict, confidence: 0.79 }, detection, [{ verdict, at: 900 }], 1000),
    ).toBe("quiet"));
  it("does not alert below 0.60", () =>
    expect(disposition({ ...verdict, confidence: 0.59 }, detection, [], 1000)).toBe("clear"));
  it("does not alert on only one positive frame", () =>
    expect(disposition(verdict, detection, [], 1000)).toBe("pending"));
  it("does not count confirmations from a different detection", () =>
    expect(
      disposition(
        verdict,
        detection,
        [{ verdict: { ...verdict, matched_detection: "fire" }, at: 900 }],
        1000,
      ),
    ).toBe("pending"));
  it("shadow mode never raises live incidents", () =>
    expect(
      disposition(verdict, { ...detection, mode: "shadow" }, [{ verdict, at: 900 }], 1000),
    ).toBe("quiet"));
  it("scores impact times confidence times customer priority", () =>
    expect(riskScore(4, 0.96, 5)).toBe(19.2));
  it("respects minimum duration", () =>
    expect(
      disposition(
        verdict,
        { ...detection, minimum_duration_sec: 10 },
        [{ verdict, at: 900 }],
        1000,
      ),
    ).toBe("pending"));
  it("respects camera schedule in India site time", () => {
    expect(scheduleActive("08:00-18:00", new Date("2026-12-05T04:00:00Z"))).toBe(true);
    expect(scheduleActive("08:00-18:00", new Date("2026-12-05T18:00:00Z"))).toBe(false);
  });
});

describe('Camera connection health',()=>{
 const now=new Date('2026-12-10T12:00:00Z').getTime();
 it('marks a camera with no frames offline',()=>expect(cameraHealth(null,5,now)).toBe('offline'));
 it('keeps a camera online inside three sampling intervals',()=>expect(cameraHealth(new Date(now-14999).toISOString(),5,now)).toBe('online'));
 it('marks a camera delayed before the offline cutoff',()=>expect(cameraHealth(new Date(now-30000).toISOString(),5,now)).toBe('delayed'));
 it('flags a stopped camera offline at exactly 10 minutes',()=>expect(cameraHealth(new Date(now-600000).toISOString(),5,now)).toBe('offline'));
});

describe('Priority camera budget',()=>{
 it('keeps highest-priority cameras at their configured base interval',async()=>{const {cameraBudget}=await import('@/lib/vision/rules');expect(cameraBudget(30,5)).toBe(30)});
 it('checks a priority-one camera five times less frequently',async()=>{const {cameraBudget}=await import('@/lib/vision/rules');expect(cameraBudget(30,1)).toBe(150)});
});
