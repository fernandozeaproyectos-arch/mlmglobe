import { afterEach, expect, it, vi } from "vitest";
vi.mock("./source-photo.server", () => ({ sourcePhotoBackfill: vi.fn() }));
vi.mock("../social/instagram.server", () => ({ autoPrepare: vi.fn() }));
import { sourcePhotoBackfill } from "./source-photo.server";
import { autoPrepare } from "../social/instagram.server";
import { runMediaCycle } from "./media-cycle.server";
const database = (acquired = true) => ({
  rpc: vi.fn(async (fn: string) => ({ data: fn === "engine_acquire_media_lease" ? acquired : null, error: null })),
  from: vi.fn(() => ({ insert: vi.fn(async () => ({ error: null })) })),
});
afterEach(() => vi.resetAllMocks());
it("isolates photo failures while preparing existing photos for Instagram and never takes the editorial lease", async () => {
  vi.mocked(sourcePhotoBackfill).mockRejectedValue(new Error("provider down"));
  vi.mocked(autoPrepare).mockResolvedValue({ prepared: 1, failures: [] });
  const db = database();
  expect(await runMediaCycle(db as never)).toMatchObject({ photo_error: "provider down", instagram: { prepared: 1 } });
  expect(sourcePhotoBackfill).toHaveBeenCalledWith(db, 20);
  expect(autoPrepare).toHaveBeenCalledWith(db);
  expect(db.rpc.mock.calls.map(([fn]) => fn)).toEqual(["engine_acquire_media_lease", "engine_release_media_lease"]);
});
it("releases the independent media lease even if Instagram preparation fails", async () => {
  vi.mocked(sourcePhotoBackfill).mockResolvedValue({ source_photos: [],scanned:0,remaining:0,audit_pending:0,audited:0,complete:true });
  vi.mocked(autoPrepare).mockRejectedValue(new Error("image storage unavailable"));
  const db = database();
  expect(await runMediaCycle(db as never)).toMatchObject({ instagram_error: "image storage unavailable" });
  expect(db.rpc.mock.calls.at(-1)?.[0]).toBe("engine_release_media_lease");
});
it("skips an overlapping media run", async () => {
  expect(await runMediaCycle(database(false) as never)).toEqual({ skipped: "media worker is already running" });
  expect(sourcePhotoBackfill).not.toHaveBeenCalled();
  expect(autoPrepare).not.toHaveBeenCalled();
});
