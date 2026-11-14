import { contentHash, isFeed, pageChange, toDetection, type Item } from "./pipeline";
import { parsePortalFeed, portalOnTopic } from "./portal-rss";
import { companyCatalog, catalogNames } from "./company-catalog.server";

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];
export type { Item };

const BATCH = 20; // all currently approved RSS sources fit in one half-hour pass
const FETCH_TIMEOUT_MS = 15000;

async function fetchText(url: string) {
  const r = await fetch(url, { headers: { "user-agent": "MLMGlobeMonitor/1.0 (+editorial monitoring)", accept: "application/rss+xml, application/atom+xml, text/html;q=0.8, */*;q=0.5" }, redirect: "follow", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).hostname}`);
  return { body: (await r.text()).slice(0, 2_000_000), type: r.headers.get("content-type") ?? "" };
}

async function reference(db: Admin) {
  const [c, d, k] = await Promise.all([
    companyCatalog(db as never),
    db.from("company_domains").select("company_id,normalized_domain,status"),
    db.from("countries").select("id,iso_code,name_en,name_es"),
  ]);
  const error = d.error ?? k.error;
  if (error) throw new Error(error.message);
  return { cos: c, doms: d.data ?? [], ctry: k.data ?? [] };
}

const rpc = (db: Admin, fn: string, args: Record<string, unknown>) => db.rpc(fn as never, args as never) as unknown as Promise<{ data: unknown; error: { message: string } | null }>;

/** Records detections atomically (dedup + evidence merge in SQL). Never creates or publishes articles. */
export async function recordDetections(db: Admin, itemId: string, runId: string, items: Item[], channel: "monitor" | "n8n", hash: string | null = null, portal = false) {
  const ref = await reference(db);
  const { data: src } = await db.from("watchlist_items").select("label").eq("id", itemId).maybeSingle();
  const rows = items.map((i) => {
    const row = toDetection(i, ref.cos.map((c) => ({ ...c, legal_name: c.legal_name ?? "" })), ref.doms, ref.ctry, channel, src?.label ?? "");
    if (!row || !portal) return row;
    const relevant = portalOnTopic(i.title, i.text, catalogNames(ref.cos));
    return { ...row, score: relevant ? Math.max(12, row.score) : 0, explanation: relevant ? `Uploaded portal sector filter; ${row.explanation}` : "Outside the uploaded portal sector filter" };
  }).filter(Boolean);
  const { data, error } = await rpc(db, "engine_record_run", { p_item: itemId, p_run: runId, p_items: rows, p_content_hash: hash });
  if (error) throw new Error(error.message);
  if (portal) {
    // A previously narrow filter must not leave company news permanently labelled low.
    const relevantUrls = rows.filter(row => row && row.score >= 12).map(row => row!.url);
    if (relevantUrls.length) {
      const recovered = await db.from("watch_signals").update({ relevance_label: "relevant", relevance_score: 12,
        relevance_explanation: "Matched the sector filter or full company catalog on a new RSS scan" })
        .eq("watchlist_item_id", itemId).eq("status", "new").eq("relevance_label", "low").is("article_id", null)
        .in("url", relevantUrls).select("id");
      if (recovered.error) throw new Error(recovered.error.message);
      if (recovered.data?.length) {
        const logged = await db.from("editorial_events").insert({ event_type: "COMPANY_CATALOG_RELEVANCE_RECOVERED", details: { source_id: itemId, recovered: recovered.data.length } });
        if (logged.error) throw new Error(logged.error.message);
      }
    }
  }
  return data as { items_found: number; new_items: number; duplicates: number; irrelevant_items: number };
}

export async function startRun(db: Admin, itemId: string) {
  const { data, error } = await db.from("monitoring_runs").insert({ watchlist_item_id: itemId, status: "running" }).select("id").single();
  if (error?.code === "23505") return null;
  if (error) throw new Error(error.message);
  return data.id;
}

export async function runSource(db: Admin, src: { id: string; url: string; feed_url: string | null; content_hash: string | null }, deadline = Date.now() + 45_000) {
  const t0 = Date.now();
  const runId = await startRun(db, src.id);
  if (!runId) return { status: "skipped", reason: "already running" };
  try {
    const { body, type } = await fetchText(src.feed_url ?? src.url);
    let items: Item[]; let hash: string | null = null;
    const portal = isFeed(type, body);
    const pageErrors: string[] = [];
    if (portal) {
      items = parsePortalFeed(body);
      // WordPress RSS defaults to ten entries. Traverse two real feed pages so
      // a few held latest items cannot hide the rest of a sector publication.
      if (src.feed_url && /<generator>[^<]*wordpress\.org/i.test(body) && !new URL(src.feed_url).searchParams.has("paged")) {
        for (const page of [2, 3]) {
          if (Date.now() + FETCH_TIMEOUT_MS >= deadline) break;
          try {
            const url = new URL(src.feed_url); url.searchParams.set("paged", String(page));
            const next = await fetchText(url.href);
            if (!isFeed(next.type, next.body)) break;
            const entries = parsePortalFeed(next.body);
            if (!entries.length) break;
            items.push(...entries);
          } catch (error) { pageErrors.push((error as Error).message.slice(0, 180)); }
        }
        items = [...new Map(items.map(item => [item.url, item])).values()];
      }
    }
    else { const p = pageChange(body, src.url, src.content_hash); items = p.items; hash = p.hash; }
    const stats = await recordDetections(db, src.id, runId, items, "monitor", hash, portal);
    // Save the actual feed payload separately from page evidence; it is not a verified full-page extraction.
    if (portal && items.length) {
      const signals = await db.from("watch_signals").select("id,url").eq("watchlist_item_id", src.id).in("url", items.map((item) => item.url));
      if (signals.error) throw new Error(signals.error.message);
      for (const signal of signals.data ?? []) {
        const item = (items as ReturnType<typeof parsePortalFeed>).find((candidate) => candidate.url === signal.url);
        if (!item?.text) continue;
        const saved = await db.from("source_evidence").select("id").eq("signal_id", signal.id).eq("evidence_kind", "discovery_excerpt").eq("url", item.url).maybeSingle();
        if (saved.error) throw new Error(saved.error.message);
        const row = { signal_id: signal.id, watchlist_item_id: src.id, evidence_kind: "discovery_excerpt", authority: "discovery_only", url: item.url, canonical_url: item.url, title: item.title, body_text: item.text, content_hash: contentHash(item.text), content_format: "feed", extraction_status: "ok", published_at: item.published && Number.isFinite(Date.parse(item.published)) ? new Date(item.published).toISOString() : null, headings: [{ policy: "rss-portal-v1", language: item.language, image_url: item.imageUrl }] };
        const stored = saved.data ? await db.from("source_evidence").update(row as never).eq("id", saved.data.id) : await db.from("source_evidence").insert(row as never);
        if (stored.error) throw new Error(stored.error.message);
      }
    }
    return { status: "completed", run_id: runId, ms: Date.now() - t0, ...stats, error: null, page_errors: pageErrors };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 500);
    const { data: failures } = await rpc(db, "engine_record_failure", { p_item: src.id, p_run: runId, p_message: msg });
    return { status: "failed", run_id: runId, ms: Date.now() - t0, error: msg, consecutive_failures: failures };
  }
}

/** One bounded, single-flight pass. `onlyId` = manual "Run now" for one source. */
export async function tick(db: Admin, onlyId?: string) {
  const holder = crypto.randomUUID();
  const { data: ok, error } = await rpc(db, "engine_acquire_lease", { p_holder: holder, p_seconds: 240 });
  if (error) throw new Error(error.message);
  if (!ok) return { skipped: "another run is in progress" };
  try {
    return await scanDueSources(db, onlyId);
  } finally {
    await rpc(db, "engine_release_lease", { p_holder: holder });
  }
}

/** The scheduled cycle already owns the engine lease; manual runs use tick(). */
export async function scanDueSources(db: Admin, onlyId?: string, deadline = Date.now() + 120_000) {
  // A terminated worker must not leave its source permanently excluded by the one-running index.
  await recoverStaleSourceRuns(db);
  const { data: due, error } = await rpc(db, "engine_due_items", { p_limit: BATCH, p_only: onlyId ?? null });
  if (error) throw new Error(error.message);
  const list = (due ?? []) as { id: string; url: string; feed_url: string | null; content_hash: string | null }[];
  if (onlyId && !list.length) return { processed: 0, results: [], skipped: "source is not eligible (paused, needs credentials, blocks automation, cooling down or already running)" };
  const results = [];
  for (let index = 0; index < list.length; index += 3) {
    if (Date.now() + FETCH_TIMEOUT_MS >= deadline) break;
    // Slow feeds cannot consume the whole discovery window before healthy ones run.
    const batch = await Promise.all(list.slice(index, index + 3).map(async s => {
      try { return { id: s.id, ...(await runSource(db, s, deadline)) }; }
      catch (error) { return { id: s.id, status: "failed", error: (error as Error).message.slice(0, 300) }; }
    }));
    results.push(...batch);
  }
  return { processed: results.length, results };
}


/** The caller owns the engine lease. Normal source requests take at most 15s;
 * only runs older than fifteen minutes are abandoned, never an active request.
 */
export async function recoverStaleSourceRuns(db: Admin) {
  const result = await db.from("monitoring_runs").update({ status: "failed", completed_at: new Date().toISOString(),
    error_message: "Previous monitoring worker interrupted; source eligible for the next scheduled retry", errors: 1 })
    .in("status", ["queued", "running"]).lt("started_at", new Date(Date.now() - 15 * 60_000).toISOString()).select("id");
  if (result.error) throw new Error(result.error.message);
  if (result.data?.length) {
    const logged = await db.from("editorial_events").insert({ event_type: "RSS_INTERRUPTED_RUNS_RECOVERED", details: { recovered: result.data.length } });
    if (logged.error) throw new Error(logged.error.message);
  }
  return result.data?.length ?? 0;
}
