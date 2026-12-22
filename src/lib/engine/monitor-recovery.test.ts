import { expect, it, vi } from "vitest";
import { recoverStaleSourceRuns } from "./monitor.server";
it("releases only interrupted monitoring runs older than fifteen minutes and records recovery", async () => {
  const select = vi.fn(async () => ({ data: [{ id: "stale" }], error: null }));
  const lt = vi.fn((_field: string, _cutoff: string) => ({ select })); const statuses = vi.fn(() => ({ lt }));
  const update = vi.fn(() => ({ in: statuses })); const insert = vi.fn(async () => ({ error: null }));
  const db = { from: (name: string) => name === "monitoring_runs" ? { update } : { insert } };
  const before = Date.now();
  expect(await recoverStaleSourceRuns(db as never)).toBe(1);
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: "failed" }));
  expect(statuses).toHaveBeenCalledWith("status", ["queued", "running"]);
  expect(lt.mock.calls[0]![0]).toBe("started_at");
  expect(Date.parse(lt.mock.calls[0]![1] as string)).toBeGreaterThanOrEqual(before - 15 * 60_000);
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({ event_type: "RSS_INTERRUPTED_RUNS_RECOVERED" }));
});
