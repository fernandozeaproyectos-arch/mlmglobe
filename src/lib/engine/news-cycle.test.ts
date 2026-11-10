import { afterEach, expect, it, vi } from "vitest";
vi.mock("./source-photo.server", () => ({ sourcePhotoBackfill: vi.fn(async () => ({ source_photos: [] })) }));
vi.mock("./monitor.server", () => ({ scanDueSources: vi.fn() }));
vi.mock("./autodraft.server", () => ({ autoDraftOnce: vi.fn() }));
vi.mock("./reeval.server", () => ({
  recentHeldSignals: vi.fn(async () => []),
  reevaluateSecondaryDrafts: vi.fn(async () => ({ results: [] })),
  retryPendingLanguages: vi.fn(async () => ({ language_retries: [] })),
}));
import { scanDueSources } from "./monitor.server";
import { autoDraftOnce } from "./autodraft.server";
import { reevaluateSecondaryDrafts, retryPendingLanguages } from "./reeval.server";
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
  vi.mocked(autoDraftOnce).mockResolvedValue({ drafted: "signal", decision: "AUTO_PUBLISH" } as never);
  vi.mocked(reevaluateSecondaryDrafts).mockResolvedValue({ results: [] });
  const db = database();
  const result = await runNewsCycle(db as never);
  expect(autoDraftOnce).toHaveBeenCalledTimes(2);
  expect(result).toMatchObject({ failed: true, errors: { monitor: "feed query unavailable" } });
  expect(db.rpc.mock.calls.map(([fn]) => fn)).toEqual(["engine_acquire_lease", "engine_release_lease"]);
});
it("isolates a failed drafting pass and recovery task so the remaining passes still run", async () => {
  vi.mocked(scanDueSources).mockResolvedValue({ processed: 0, results: [] });
  vi.mocked(autoDraftOnce).mockRejectedValueOnce(new Error("temporary database failure"))
    .mockResolvedValueOnce({ drafted: "next-signal" } as never);
  vi.mocked(reevaluateSecondaryDrafts).mockRejectedValue(new Error("recovery failed"));
  const result = await runNewsCycle(database() as never);
  expect(autoDraftOnce).toHaveBeenCalledTimes(2);
  expect(retryPendingLanguages).toHaveBeenCalledOnce();
  expect(result).toMatchObject({ failed: true, errors: { draft_0: "temporary database failure", recovery: "recovery failed" } });
});
it("does no work when another cycle owns the lease", async () => {
  const db = database(false);
  expect(await runNewsCycle(db as never)).toEqual({ skipped: "another run is in progress" });
  expect(scanDueSources).not.toHaveBeenCalled();
  expect(autoDraftOnce).not.toHaveBeenCalled();
  expect(db.rpc).toHaveBeenCalledTimes(1);
});
it("releases the lease when recording the heartbeat fails", async () => {
  vi.mocked(scanDueSources).mockResolvedValue({ processed: 0, results: [] });
  vi.mocked(autoDraftOnce).mockResolvedValue({ skipped: "no eligible story" });
  const db = database();
  db.from.mockReturnValue({ insert: vi.fn(async () => ({ error: { message: "write unavailable" } })) } as never);
  await expect(runNewsCycle(db as never)).rejects.toThrow("Could not record news cycle");
  expect(db.rpc.mock.calls.at(-1)?.[0]).toBe("engine_release_lease");
});
