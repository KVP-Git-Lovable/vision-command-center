import { beforeEach, describe, expect, it, vi } from "vitest";

const createSignedUrls = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: () => ({ createSignedUrls }) } },
}));

import {
  cachedSnapshotUrl,
  clearSnapshotUrls,
  forgetSnapshotUrl,
  snapshotUrl,
} from "@/lib/vision/snapshot-urls";

describe("snapshot links", () => {
  beforeEach(() => {
    vi.useRealTimers();
    clearSnapshotUrls();
    createSignedUrls.mockReset();
    createSignedUrls.mockImplementation(async (paths: string[]) => ({
      data: paths.map((path) =>
        path === "missing"
          ? { path, signedUrl: "", error: "not found" }
          : { path, signedUrl: `https://x/${path}?n=${createSignedUrls.mock.calls.length}` },
      ),
    }));
  });

  it("asks once for pictures requested together, and once per picture", async () => {
    const urls = await Promise.all(["a", "b", "a"].map((p) => snapshotUrl("s", p)));
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls.mock.calls[0]?.[0]).toEqual(["a", "b"]);
    expect(urls).toEqual(["https://x/a?n=1", "https://x/b?n=1", "https://x/a?n=1"]);
  });

  it("reuses the same link on the next visit until it is close to running out", async () => {
    await snapshotUrl("s", "a");
    expect(await snapshotUrl("s", "a")).toBe("https://x/a?n=1");
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    vi.useFakeTimers({ now: Date.now() + 26 * 60 * 1000, toFake: ["Date"] });
    expect(cachedSnapshotUrl("s", "a")).toBe("");
    expect(await snapshotUrl("s", "a")).toBe("https://x/a?n=2");
  });

  it("does not remember a missing picture, a forgotten link, or a failed request", async () => {
    expect(await snapshotUrl("s", "missing")).toBe("");
    await snapshotUrl("s", "a");
    forgetSnapshotUrl("s", "a");
    expect(cachedSnapshotUrl("s", "a")).toBe("");
    createSignedUrls.mockRejectedValueOnce(new Error("offline"));
    expect(await snapshotUrl("s", "a")).toBe("");
    expect(await snapshotUrl("s", "a")).toContain("https://x/a");
  });

  it("drops links that arrive after signing out", async () => {
    let finish: (v: unknown) => void = () => {};
    createSignedUrls.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const pending = snapshotUrl("s", "a");
    await vi.waitFor(() => expect(createSignedUrls).toHaveBeenCalled());
    clearSnapshotUrls();
    finish({ data: [{ path: "a", signedUrl: "https://x/old" }] });
    expect(await pending).toBe("");
    expect(cachedSnapshotUrl("s", "a")).toBe("");
  });
});
