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
 it('keeps a quiet camera online between its one-minute heartbeat pictures',()=>expect(cameraHealth(new Date(now-67000).toISOString(),5,now)).toBe('online'));
 it('marks a camera delayed after 75 seconds without a picture',()=>expect(cameraHealth(new Date(now-75000).toISOString(),5,now)).toBe('delayed'));
 it('flags a stopped camera offline at exactly 10 minutes',()=>expect(cameraHealth(new Date(now-600000).toISOString(),5,now)).toBe('offline'));
});

describe('Priority camera budget',()=>{
 it('keeps highest-priority cameras at their configured base interval',async()=>{const {cameraBudget}=await import('@/lib/vision/rules');expect(cameraBudget(30,5)).toBe(30)});
 it('checks a priority-one camera five times less frequently',async()=>{const {cameraBudget}=await import('@/lib/vision/rules');expect(cameraBudget(30,1)).toBe(150)});
});

describe('Daily AI budget of $10 across 10 cameras',()=>{
 const base={budget:10,cameras:10,orgSpend:0,cameraSpend:0,windowFraction:0.5,nextCost:0.015,priority:false};
 it('stops all AI checks once the next check would pass $10 for the day',async()=>{const {aiGate}=await import('@/lib/vision/rules');expect(aiGate({...base,orgSpend:9.99})).toBe('budget_reached');expect(aiGate({...base,orgSpend:9.99,priority:true})).toBe('budget_reached')});
 it('gives each camera an equal $1 share spent evenly through the day',async()=>{const {aiGate}=await import('@/lib/vision/rules');expect(aiGate({...base,cameraSpend:0.48})).toBe('ok');expect(aiGate({...base,cameraSpend:0.49})).toBe('paced')});
 it('lets a suspected incident be confirmed without waiting for the pace',async()=>{const {aiGate}=await import('@/lib/vision/rules');expect(aiGate({...base,cameraSpend:0.9,nextCost:0.09,priority:true})).toBe('ok')});
 it('measures how much of the monitoring day has passed',async()=>{const {windowFraction}=await import('@/lib/vision/rules');expect(windowFraction('00:00','23:59',new Date('2026-12-10T12:00:00Z'),'UTC')).toBeCloseTo(0.5,2);expect(windowFraction('08:00','17:59',new Date('2026-12-10T13:00:00Z'),'UTC')).toBeCloseTo(0.5,2);expect(windowFraction('22:00','05:59',new Date('2026-12-10T02:00:00Z'),'UTC')).toBeCloseTo(0.5,2)});
 it('warns at 80% and reports the budget reached at 100%',async()=>{const {summariseUsage}=await import('@/components/vision/cost-panel');const row=(ai_cost:number)=>({camera_id:'c',ai_cost,first_looks:1,full_checks:0,held_frames:0,failed_checks:0,frames_received:1});expect(summariseUsage([row(7.9)],10).level).toBe('ok');expect(summariseUsage([row(4),row(4)],10).level).toBe('warning');expect(summariseUsage([row(10)],10).level).toBe('reached')});
});
