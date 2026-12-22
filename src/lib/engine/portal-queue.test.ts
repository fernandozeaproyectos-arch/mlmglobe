import { afterEach, expect, it, vi } from "vitest";
vi.mock("./source-photo.server", () => ({ sourceArticlePhoto: vi.fn(async () => "photo") }));
import { portalQueue, publishPortalQueue } from "./portal-rss.server";
import { sourceArticlePhoto } from "./source-photo.server";

const source = { label: "Amway Newsroom", status: "active", verification_status: "verified", source_language: "es", feed_url: "https://amway.com/feed" };
const signal = (id: string, article_id: string | null = null) => ({ id, article_id, headline: "Amway anuncia una nueva oficina", url: `https://amway.com/${id}`, source_excerpt: null, watchlist_items: source });
function database(rows: ReturnType<typeof signal>[], failPublish = false, publishedAt = new Date().toISOString()) {
  const calls: { table: string; method: string; args: any[] }[] = [];
  const events: any[] = []; const published = new Set<string>(); const rejected = new Set<string>();
  let failing = failPublish;
  const rpc = vi.fn(async (name: string, args: any) => {
    if (name === "portal_rss_create_draft") {
      const row = rows.find(row => row.id === args.p_signal)!;
      row.article_id = `article-${row.id}`;
      return { data: row.article_id, error: null };
    }
    if (name === "portal_rss_publish") {
      if (failing) { failing = false; return { data: null, error: { message: "temporary database failure" } }; }
      published.add(args.p_article); return { data: true, error: null };
    }
    if (name === "portal_rss_reject_no_cover") { rejected.add(args.p_signal); return { data: true, error: null }; }
    return { data: null, error: null };
  });
  return {
    calls, rpc, events,
    from(table: string) {
      let resume = false; let cursor = ""; let operation = "select"; let id = "";
      const chain: any = new Proxy({}, { get(_, method) {
        if (method === "then") return (resolve: any) => {
          if (operation !== "select") return resolve({ error: null });
          if (table === "watch_signals") return resolve({ data: rows.filter(row => !rejected.has(row.id) && !!row.article_id === resume && row.id > cursor && !published.has(row.article_id ?? "")).slice(0, 100), error: null });
          if (table === "editorial_events") return resolve({ data: events.filter(event => event.signal_id === id && ["PORTAL_RSS_FAILED", "PORTAL_RSS_HOLD", "PORTAL_RSS_DUPLICATE"].includes(event.event_type)).slice(-1).map(event => ({ ...event, occurred_at: new Date(Date.now() - 120_000).toISOString() })), error: null });
          if (table === "source_evidence") return resolve({ data: { title: "Amway anuncia una nueva oficina", body_text: "La empresa Amway anuncia una oficina para los distribuidores.", published_at: publishedAt, headings: [{ language: "es" }] }, error: null });
          return resolve({ data: null, error: null });
        };
        return (...args: any[]) => {
          calls.push({ table, method: String(method), args });
          if (method === "not" && args[0] === "article_id") resume = true;
          if (method === "gt") cursor = args[1];
          if (method === "eq" && args[0] === "signal_id") id = args[1];
          if (method === "insert" || method === "update") operation = method;
          if (method === "insert" && table === "editorial_events") events.push(args[0]);
          return chain;
        };
      } }); return chain;
    },
  };
}
afterEach(() => vi.clearAllMocks());
it("traverses beyond the first hundred candidates using a stable cursor", async () => {
  const db = database(Array.from({ length: 125 }, (_, i) => signal(String(i).padStart(3, "0"))));
  const ids: string[] = [];
  for await (const row of portalQueue(db as never, Date.now() + 120_000)) ids.push(row.id);
  expect(ids).toHaveLength(125); expect(new Set(ids).size).toBe(125);
  expect(db.calls).toContainEqual({ table: "watch_signals", method: "gt", args: ["id", "099"] });
});
it("recovers linked portal drafts before new signals and restricts recovery to unpublished portal articles", async () => {
  const db = database([signal("new"), signal("pending", "existing-draft")]); const ids: string[] = [];
  for await (const row of portalQueue(db as never, Date.now() + 120_000)) ids.push(row.id);
  expect(ids).toEqual(["pending", "new"]);
  expect(db.calls).toContainEqual({ table: "watch_signals", method: "eq", args: ["articles.rss_policy", "rss-portal-v1"] });
  expect(db.calls).toContainEqual({ table: "watch_signals", method: "in", args: ["articles.state", ["draft", "in_review"]] });
});
it("resumes the same draft after a transient publication failure without creating a duplicate", async () => {
  const db = database([signal("today")], true);
  expect(await publishPortalQueue(db as never, Date.now() + 120_000)).toMatchObject({ published: 0, results: [{ decision: "failed" }] });
  expect(await publishPortalQueue(db as never, Date.now() + 120_000)).toMatchObject({ published: 1 });
  expect(db.rpc.mock.calls.filter(([name]) => name === "portal_rss_create_draft")).toHaveLength(1);
  expect(db.rpc.mock.calls.filter(([name]) => name === "portal_rss_publish")).toHaveLength(2);
});
it("continues to eligible news beyond the first hundred editorial holds", async () => {
  const rows = Array.from({ length: 100 }, (_, i) => signal(String(i).padStart(3, "0")));
  rows.push(signal("today")); const db = database(rows);
  db.events.push(...rows.slice(0, 100).map(row => ({ signal_id: row.id, event_type: "PORTAL_RSS_HOLD" })));
  expect(await publishPortalQueue(db as never, Date.now() + 120_000)).toMatchObject({ published: 1, results: [{ signal: "today" }] });
});
it("stops discovery when insufficient time remains for a cover and publication", async () => {
  const db = database([signal("today")]); const ids: string[] = [];
  for await (const row of portalQueue(db as never, Date.now() + 10_000)) ids.push(row.id);
  expect(ids).toEqual([]); expect(db.calls).toEqual([]);
});

it("retries a temporary missing-cover hold on the existing draft while preserving editorial holds", async () => {
  const db = database([signal("today", "existing-draft")]);
  db.events.push({ signal_id: "today", event_type: "PORTAL_RSS_HOLD", details: { reasons: ["missing_cover"] } });
  expect(await publishPortalQueue(db as never, Date.now() + 120_000)).toMatchObject({ published: 1 });
  expect(db.rpc.mock.calls.filter(([name]) => name === "portal_rss_create_draft")).toHaveLength(0);
});
it("rejects a missing real cover without publishing it and continues with the next article", async () => {
  vi.mocked(sourceArticlePhoto).mockRejectedValueOnce(new Error("No usable original cover"));
  const db = database([signal("a-no-photo"), signal("b-has-photo")]);
  const result = await publishPortalQueue(db as never, Date.now() + 120_000);
  expect(result).toMatchObject({ published: 1, results: [{ signal: "a-no-photo", decision: "rejected" }, { signal: "b-has-photo", decision: "published" }] });
  expect(db.rpc.mock.calls).toContainEqual(["portal_rss_reject_no_cover", { p_signal: "a-no-photo", p_reason: "No usable original cover" }]);
  expect(db.rpc.mock.calls.filter(([name]) => name === "portal_rss_publish")).toHaveLength(1);
  expect(await publishPortalQueue(db as never, Date.now() + 120_000)).toMatchObject({ processed: 0 });
});
it("caps concurrent successful publications at ten and reports the real batch count", async () => {
  const db = database(Array.from({ length: 15 }, (_, index) => signal(String(index).padStart(2, '0'))));
  const result = await publishPortalQueue(db as never, Date.now() + 120_000);
  expect(result).toMatchObject({ target: 10, minimum_target: 5, target_met: true, published: 10 });
  expect(db.rpc.mock.calls.filter(([name]) => name === 'portal_rss_publish')).toHaveLength(10);
});
it("continues publishing another story while one original-photo download is slow", async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  vi.mocked(sourceArticlePhoto).mockImplementationOnce(async () => { await gate; return 'photo'; });
  const db = database([signal('a-slow'), signal('b-fast')]);
  const pending = publishPortalQueue(db as never, Date.now()+120_000);
  try { await vi.waitFor(() => expect(db.rpc.mock.calls).toContainEqual(['portal_rss_publish', { p_article: 'article-b-fast' }])); }
  finally { release(); }
  expect(await pending).toMatchObject({ published: 2, target_met: false });
});

it("holds historical feed entries before creating a draft or requesting its cover", async () => {
  const db = database([signal("old")], false, "2024-01-01T12:00:00Z");
  expect(await publishPortalQueue(db as never, Date.now() + 120_000)).toMatchObject({ published: 0 });
  expect(db.events).toContainEqual(expect.objectContaining({
    event_type: "PORTAL_RSS_HOLD",
    details: expect.objectContaining({ reasons: ["stale_feed_entry"] }),
  }));
  expect(db.rpc).not.toHaveBeenCalled();
  expect(sourceArticlePhoto).not.toHaveBeenCalled();
});
