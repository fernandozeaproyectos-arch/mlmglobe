import jpeg from "jpeg-js";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("./source-photo.server", () => ({ sourceArticlePhoto: vi.fn() }));
import { sourceArticlePhoto } from "./source-photo.server";
import { publicCover } from "./public-cover.server";

function database(options: { busy?: boolean; cooldown?: boolean; private?: boolean; changed?: boolean; failAssign?: boolean } = {}) {
  const calls: { table: string; operation: string; args: unknown }[] = [];
  const blob = new Blob([new Uint8Array(jpeg.encode({ width: 4, height: 4, data: new Uint8Array(4*4*4).fill(100) }, 70).data).buffer]);
  const download = vi.fn(async (path: string) => ({ data: path === "corrupt.jpg" ? new Blob(["<html>Error</html>"]) : path === "fresh.jpg" ? blob : null, error: ["fresh.jpg", "corrupt.jpg"].includes(path) ? null : { message: "Object not found" } }));
  const rpc = vi.fn(async (name: string) => ({ data: name === "engine_acquire_media_lease" ? !options.busy : null, error: null }));
  const db = {
    calls, rpc, download,
    storage: { from: () => ({ download }) },
    from(table: string) {
      let operation = "select"; let path: unknown;
      const chain: any = new Proxy({}, { get(_, name) {
        if (name === "then") return (resolve: any) => {
          if (operation === "insert") return resolve({ error: null });
          if (operation === "update") return resolve({ data: options.changed ? [] : [{ id: "article" }], error: options.failAssign ? { message: "assignment failed" } : null });
          const data = table === "articles" ? options.private ? null : { id: "article", featured_image_id: null }
            : table === "watch_signals" ? { id: "signal" }
            : table === "editorial_events" ? options.cooldown ? [{ occurred_at: new Date().toISOString() }] : []
            : table === "media_assets" ? { storage_path: path ?? "fresh.jpg", rights_status: "editorial_source", processing_status: "ready" } : null;
          return resolve({ data, error: null });
        };
        return (...args: unknown[]) => {
          calls.push({ table, operation: String(name), args });
          if (name === "update" || name === "insert") operation = name;
          if (name === "eq" && args[0] === "storage_path") path = args[1];
          return chain;
        };
      } });
      return chain;
    },
  };
  return db;
}
afterEach(() => vi.resetAllMocks());
it("serves an existing readable cover without fetching its source or taking a repair lease", async () => {
  const db = database();
  expect(await publicCover(db, "en", "story", "fresh.jpg", true)).toMatchObject({ type: "image/jpeg" });
  expect(db.rpc).not.toHaveBeenCalled(); expect(sourceArticlePhoto).not.toHaveBeenCalled();
});
it("recovers, attaches and serves the original photo when a public article has no cover", async () => {
  vi.mocked(sourceArticlePhoto).mockResolvedValue("new-photo"); const db = database();
  expect(await publicCover(db, "en", "story", null, true)).toMatchObject({ type: "image/jpeg" });
  expect(sourceArticlePhoto).toHaveBeenCalledWith(db, "signal", "article");
  expect(db.calls).toContainEqual({ table: "articles", operation: "update", args: [{ featured_image_id: "new-photo" }] });
  expect(db.rpc.mock.calls.map(([name]) => name)).toEqual(["engine_acquire_media_lease", "engine_release_media_lease"]);
});
it("repairs a broken file even if the public article already has an image path", async () => {
  vi.mocked(sourceArticlePhoto).mockResolvedValue("new-photo"); const db = database();
  expect(await publicCover(db, "en", "story", "missing.jpg", true)).not.toBeNull();
  expect(db.download).toHaveBeenCalledWith("missing.jpg"); expect(db.download).toHaveBeenCalledWith("fresh.jpg");
});
it("never starts source-photo recovery for a private article or partner content", async () => {
  expect(await publicCover(database({ private: true }), "en", "draft", null, true)).toBeNull();
  expect(await publicCover(database(), "en", "partner", null, false)).toBeNull();
  expect(sourceArticlePhoto).not.toHaveBeenCalled();
});
it("does not start a second repair while the shared media worker is running", async () => {
  const db = database({ busy: true }); expect(await publicCover(db, "en", "story", null, true)).toBeNull();
  expect(sourceArticlePhoto).not.toHaveBeenCalled(); expect(db.rpc).toHaveBeenCalledTimes(1);
});
it("honors the persistent per-article retry cooldown and releases the lease", async () => {
  const db = database({ cooldown: true }); expect(await publicCover(db, "en", "story", null, true)).toBeNull();
  expect(sourceArticlePhoto).not.toHaveBeenCalled(); expect(db.rpc).toHaveBeenCalledTimes(2);
});
it("records source failures without exposing them to readers and always releases the lease", async () => {
  vi.mocked(sourceArticlePhoto).mockRejectedValue(new Error("Source HTTP 503")); const db = database();
  expect(await publicCover(db, "en", "story", null, true)).toBeNull();
  expect(db.calls.some(call => call.table === "editorial_events" && call.operation === "insert" && JSON.stringify(call.args).includes("SOURCE_PHOTO_FAILED"))).toBe(true);
  expect(db.rpc).toHaveBeenCalledTimes(2);
});
it("does not overwrite a cover assigned concurrently by an editor", async () => {
  vi.mocked(sourceArticlePhoto).mockResolvedValue("new-photo"); const db = database({ changed: true });
  expect(await publicCover(db, "en", "story", null, true)).toBeNull();
  expect(db.calls).toContainEqual({ table: "articles", operation: "is", args: ["featured_image_id", null] });
  expect(db.download).not.toHaveBeenCalled();
});

it("replaces an object containing HTML instead of serving it as a JPEG indefinitely", async () => {
  vi.mocked(sourceArticlePhoto).mockResolvedValue("new-photo"); const db = database();
  expect(await publicCover(db, "en", "story", "corrupt.jpg", true)).toMatchObject({ type: "image/jpeg" });
  expect(sourceArticlePhoto).toHaveBeenCalledOnce();
});
