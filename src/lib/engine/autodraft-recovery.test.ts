import { afterEach, expect, it, vi } from "vitest";
vi.mock("./evidence.server", () => ({ retrieveEvidence: vi.fn(async () => { throw new Error("source unavailable"); }) }));
import { retrieveEvidence } from "./evidence.server";
import { autoDraftOnce } from "./autodraft.server";
const lead = (id: string) => ({
  id, headline: "Direct selling company expands operations in Mexico", url: `https://example.com/${id}`,
  source_excerpt: "Direct selling company announces expansion", company_id: null,
  watchlist_items: { label: "Industry News", tier: "tier_c", kind: "media_outlet", status: "active", verification_status: "verified" },
});
function database() {
  const writes: any[] = [];
  const now = new Date().toISOString();
  const data: Record<string, unknown> = {
    authors: { id: "author" },
    watch_signals: Array.from({ length: 6 }, (_, i) => lead(String(i))),
    editorial_events: Array.from({ length: 5 }, (_, i) => ({ signal_id: String(i), event_type: "AUTO_SOURCE_ATTEMPT", occurred_at: now })),
  };
  return { writes, from: (table: string) => {
    let inserted = false;
    const chain: any = new Proxy({}, { get(_, key) {
      if (key === "then") return (resolve: any) => resolve({ data: inserted ? null : data[table], count: 0, error: null });
      return (...args: any[]) => { if (key === "insert") { writes.push(args[0]); inserted = true; } return chain; };
    } });
    return chain;
  } };
}
afterEach(() => vi.clearAllMocks());
it("moves past failed source retrievals during their cooldown instead of starving later news", async () => {
  const db = database();
  expect(await autoDraftOnce(db as never)).toEqual({ skipped: "no eligible story" });
  expect(retrieveEvidence).toHaveBeenCalledExactlyOnceWith(db, "5", { related: false });
  expect(db.writes).toEqual(expect.arrayContaining([
    expect.objectContaining({ event_type: "AUTO_SOURCE_ATTEMPT", signal_id: "5" }),
    expect.objectContaining({ event_type: "AUTO_SOURCE_FAILED", signal_id: "5" }),
  ]));
});
it("stops before starting another network retrieval when the cycle budget is exhausted", async () => {
  expect(await autoDraftOnce(database() as never, { deadline: Date.now() })).toEqual({ skipped: "cycle time budget reached" });
  expect(retrieveEvidence).not.toHaveBeenCalled();
});
