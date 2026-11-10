import { it, expect, vi, afterEach } from "vitest";
vi.mock("./compose.server", () => ({
  composeSocialImages: vi.fn(async () => ({
    feed_path: "social/p/feed.jpg",
    story_path: "social/p/story.jpg",
  })),
}));
import { composeSocialImages } from "./compose.server";
import { autoPrepare, socialTick, postPackage, connectionStatus } from "./instagram.server";

// A query recorder with staged results, so selection filters and state transitions are observable.
function database(responses: Record<string, any[]>) {
  const queries: any[] = [];
  return {
    queries,
    rpc: vi.fn(async () => ({ data: null, error: null })),
    storage: {
      from: () => ({
        createSignedUrls: async () => ({
          data: [
            { signedUrl: "https://example.com/feed.jpg" },
            { signedUrl: "https://example.com/story.jpg" },
          ],
        }),
      }),
    },
    from(table: string) {
      const query: any = { table, calls: [] };
      queries.push(query);
      const chain: any = new Proxy(
        {},
        {
          get(_, key) {
            if (key === "then")
              return (resolve: any) =>
                resolve(responses[table]?.shift() ?? { data: null, error: null });
            return (...args: any[]) => {
              query.calls.push([key, ...args]);
              return chain;
            };
          },
        },
      );
      return chain;
    },
  };
}
const article = {
  id: "a",
  title: "A company appoints Jane Roe",
  slug: "a",
  nature: "editorial",
  media_assets: {
    id: "m",
    processing_status: "ready",
    rights_status: "licensed",
    storage_path: "photo.jpg",
  },
};
const pkg = { id: "p", article_id: "a", status: "needs_images", feed_path: null, story_path: null };
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it("automatically creates distinct designs and approves a news package without opening the browser", async () => {
  const db = database({
    articles: [{ data: [article] }],
    profiles: [{ data: { id: "admin" } }],
    social_packages: [{ data: [pkg] }],
  });
  expect(await autoPrepare(db)).toEqual({ prepared: 1, failures: [] });
  expect(composeSocialImages).toHaveBeenCalledWith(
    db,
    "p",
    "photo.jpg",
    article.title,
    "https://mlmglobe.com",
  );
  expect(
    db.queries.find((q) => q.calls.some((c: any) => c[0] === "update"))?.calls[0][1],
  ).toMatchObject({
    status: "approved",
    feed_path: "social/p/feed.jpg",
    story_path: "social/p/story.jpg",
  });
});
it("still prepares news while publishing is paused, and makes no Instagram call", async () => {
  const db = database({
    articles: [{ data: [article] }],
    profiles: [{ data: { id: "admin" } }],
    social_packages: [{ data: [pkg] }],
    social_settings: [{ data: { auto_post: true, paused: true } }],
  });
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  expect(await socialTick(db)).toMatchObject({
    preparation: { prepared: 1 },
    skipped: "paused after errors",
  });
  expect(fetch).not.toHaveBeenCalled();
});
it("reports the real article query failure rather than silently returning nothing approved", async () => {
  const db = database({
    articles: [{ error: { message: "join unavailable" } }],
    social_settings: [{ data: { auto_post: false } }],
  });
  expect(await socialTick(db)).toMatchObject({
    preparation: { error: "Article selection: join unavailable" },
  });
  expect(
    db.queries.some(
      (q) => q.table === "social_post_log" && q.calls[0]?.[1]?.action === "prepare_failed",
    ),
  ).toBe(true);
});
it("includes bounded failed retries and excludes already posted/claimed feed IDs", async () => {
  vi.stubEnv("INSTAGRAM_ACCESS_TOKEN", "test-token");
  vi.stubEnv("INSTAGRAM_ACCOUNT_ID", "account");
  const db = database({
    articles: [{ data: [] }],
    social_settings: [{ data: { auto_post: true, paused: false } }],
    social_packages: [{ data: [] }],
  });
  await socialTick(db);
  const calls = db.queries.find((q) => q.table === "social_packages")!.calls;
  expect(calls).toContainEqual(["in", "status", ["approved", "failed"]]);
  expect(calls).toContainEqual(["lt", "attempts", 3]);
  expect(calls).toContainEqual(["is", "ig_feed_id", null]);
});
it("publishes feed and Story only after the containers are ready, then records both IDs", async () => {
  vi.stubEnv("INSTAGRAM_ACCESS_TOKEN", "test-token");
  vi.stubEnv("INSTAGRAM_ACCOUNT_ID", "account");
  const fetch = vi.fn(
    async (url: any) =>
      new Response(
        JSON.stringify(
          String(url).includes("example.com")
            ? {}
            : String(url).includes("status_code")
              ? { status_code: "FINISHED" }
              : String(url).includes("permalink")
                ? { permalink: "https://instagram.com/p/test" }
                : { id: "ig-id" },
        ),
      ),
  );
  vi.stubGlobal("fetch", fetch);
  const db = database({
    social_settings: [{ data: { paused: false } }],
    social_packages: [
      {
        data: {
          ...pkg,
          status: "approved",
          approved_by: "admin",
          feed_path: "social/p/feed.jpg",
          story_path: "social/p/story.jpg",
          public_url: "https://example.com/news",
          caption: "Company news\n\n#MLMGlobe #DirectSelling",
          attempts: 0,
          articles: { state: "published", title: article.title, media_assets: article.media_assets },
        },
      },
      { data: [{ id: "p" }] },
      { data: null },
    ],
  });
  expect(await postPackage(db, "p")).toEqual({ feedId: "ig-id", storyId: "ig-id" });
  expect(fetch.mock.calls.filter((c) => String(c[0]).includes("media_publish"))).toHaveLength(2);
  expect(
    db.queries.some((q) =>
      q.calls.some((c: any) => c[0] === "update" && c[1]?.status === "posted"),
    ),
  ).toBe(true);
});

it("connection status validates Meta and surfaces expired credentials without exposing the token", async () => {
  vi.stubEnv("INSTAGRAM_ACCESS_TOKEN", "private-test-token");
  vi.stubEnv("INSTAGRAM_ACCOUNT_ID", "account");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("Expired token private-test-token", { status: 401 })),
  );
  const result = await connectionStatus();
  expect(result.connected).toBe(false);
  expect(result.error).toContain("Expired token");
  expect(result.error).not.toContain("private-test-token");
});

it.each([null, { ...article.media_assets, id: "a1b2c3d4-0000-4000-8000-000000000202" }, { ...article.media_assets, storage_path: "photo.webp" }])("never composes or approves without the article photograph", async (media_assets) => {
  const db = database({ articles: [{ data: [{ ...article, media_assets }] }], profiles: [{ data: { id: "admin" } }], social_packages: [{ data: [pkg] }] });
  expect(await autoPrepare(db)).toMatchObject({ prepared: 0, failures: [expect.any(String)] });
  expect(composeSocialImages).not.toHaveBeenCalled();
  expect(db.queries.some((q) => q.calls.some((c: any) => c[0] === "update" && c[1]?.status === "approved"))).toBe(false);
});
