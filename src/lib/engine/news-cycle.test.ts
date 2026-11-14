import { afterEach, expect, it, vi } from "vitest";
vi.mock("./company-feeds.server", () => ({ discoverCompanyFeeds: vi.fn(async () => ({ checked: 0, added: 0 })) }));
vi.mock("./source-photo.server", () => ({ sourcePhotoBackfill: vi.fn(async () => ({ source_photos: [] })) }));
vi.mock("./monitor.server", () => ({ scanDueSources: vi.fn() }));
vi.mock("./portal-rss.server", () => ({ publishPortalQueue: vi.fn() }));
import { scanDueSources } from "./monitor.server";
import { publishPortalQueue } from "./portal-rss.server";
import { sourcePhotoBackfill } from "./source-photo.server";
import { discoverCompanyFeeds } from "./company-feeds.server";
import { runNewsCycle } from "./news-cycle.server";

function database(acquired = true) {
  return {
    rpc: vi.fn(async (fn: string) => ({ data: fn === "engine_acquire_lease" ? acquired : null, error: null })),
    from: vi.fn(() => ({ insert: vi.fn(async () => ({ error: null })) })),
  };
}
afterEach(() => vi.resetAllMocks());
it("continues publication from the existing queue when discovery fails and records the partial failure", async () => {
  vi.mocked(scanDueSources).mockRejectedValue(new Error("feed query unavailable"));
  vi.mocked(publishPortalQueue).mockResolvedValue({ drafted: "signal", decision: "AUTO_PUBLISH" } as never);
  const db = database();
  const result = await runNewsCycle(db as never);
  expect(publishPortalQueue).toHaveBeenCalledOnce();
  expect(result).toMatchObject({ failed: true, errors: { monitor: "feed query unavailable" } });
  expect(db.rpc.mock.calls.map(([fn]) => fn)).toEqual(["engine_acquire_lease", "engine_release_lease"]);
});
it("repairs existing covers before processing the new queue and isolates photo failures", async () => {
  vi.mocked(scanDueSources).mockResolvedValue({ processed: 0, results: [] });
  vi.mocked(sourcePhotoBackfill).mockRejectedValueOnce(new Error("source unavailable"));
  vi.mocked(publishPortalQueue).mockResolvedValue({ published: 1 } as never);
  const result = await runNewsCycle(database() as never);
  expect(publishPortalQueue).toHaveBeenCalledOnce();
  expect(vi.mocked(sourcePhotoBackfill).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(publishPortalQueue).mock.invocationCallOrder[0]!);
  expect(result).toMatchObject({ publishing: { published: 1 }, errors: { source_photos: "source unavailable" } });
});
it("does no work when another cycle owns the lease", async () => {
  const db = database(false);
  expect(await runNewsCycle(db as never)).toEqual({ skipped: "another run is in progress" });
  expect(scanDueSources).not.toHaveBeenCalled();
  expect(publishPortalQueue).not.toHaveBeenCalled();
  expect(db.rpc).toHaveBeenCalledTimes(1);
});
it("releases the lease when recording the heartbeat fails", async () => {
  vi.mocked(scanDueSources).mockResolvedValue({ processed: 0, results: [] });
  vi.mocked(publishPortalQueue).mockResolvedValue({ policy: "rss-portal-v1", target: 10, minimum_target: 5, target_met: false, processed: 0, published: 0, results: [], ai_calls: 0 });
  const db = database();
  db.from.mockReturnValue({ insert: vi.fn(async () => ({ error: { message: "write unavailable" } })) } as never);
  await expect(runNewsCycle(db as never)).rejects.toThrow("Could not record news cycle");
  expect(db.rpc.mock.calls.at(-1)?.[0]).toBe("engine_release_lease");
});
it("keeps discovering news and publishing if catalog feed expansion fails", async () => {
  vi.mocked(discoverCompanyFeeds).mockRejectedValueOnce(new Error("one catalog service unavailable"));
  vi.mocked(scanDueSources).mockResolvedValue({ processed: 0, results: [] });
  vi.mocked(publishPortalQueue).mockResolvedValue({ published: 1 } as never);
  const result = await runNewsCycle(database() as never);
  expect(scanDueSources).toHaveBeenCalledOnce();
  expect(result).toMatchObject({ publishing: { published: 1 }, errors: { company_coverage: "one catalog service unavailable" } });
});
