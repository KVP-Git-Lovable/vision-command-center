import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PARK_MS,
  closeAllParked,
  parkConnection,
  takeParked,
  type LiveConnection,
} from "@/lib/vision/parked-streams";

function connection() {
  const pc = { connectionState: "connected", onconnectionstatechange: null, close: vi.fn() };
  return {
    pc: pc as unknown as RTCPeerConnection & { connectionState: string },
    stream: {} as MediaStream,
    sessionUrl: "https://relay/session",
    token: "pass",
  } satisfies LiveConnection;
}

describe("held live connections", () => {
  const fetchMock = vi.fn(async () => new Response());
  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    closeAllParked();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("hands a working connection back once, and never closes it afterwards", () => {
    const held = connection();
    parkConnection("a", held);
    expect(takeParked("a")).toBe(held);
    expect(takeParked("a")).toBeNull();
    vi.advanceTimersByTime(PARK_MS * 2);
    expect(held.pc.close).not.toHaveBeenCalled();
  });

  it("ends the viewing on the relay when nobody comes back in time", () => {
    const held = connection();
    parkConnection("a", held);
    vi.advanceTimersByTime(PARK_MS);
    expect(held.pc.close).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://relay/session",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(takeParked("a")).toBeNull();
  });

  it("drops a connection that was lost while held", () => {
    const held = connection();
    parkConnection("a", held);
    Object.assign(held.pc, { connectionState: "failed" });
    held.pc.onconnectionstatechange?.(new Event("change"));
    expect(held.pc.close).toHaveBeenCalledTimes(1);
    expect(takeParked("a")).toBeNull();
  });

  it("ends every held connection on sign-out", () => {
    const one = connection(),
      two = connection();
    parkConnection("a", one);
    parkConnection("b", two);
    closeAllParked();
    expect(one.pc.close).toHaveBeenCalled();
    expect(two.pc.close).toHaveBeenCalled();
  });
});
