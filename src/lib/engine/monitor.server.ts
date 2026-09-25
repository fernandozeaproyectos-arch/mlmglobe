import { createHash } from "node:crypto";

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];
export type Item = { title: string; url: string; published?: string; text: string };

const BATCH = 5; // sources per tick
const MAX_ITEMS = 20; // items per source per run
const MAX_FAILURES = 3; // consecutive failures before a source is skipped until a human resets it
const KEYWORDS = ["direct selling", "network marketing", "mlm", "multi-level", "venta directa", "multinivel", "distributor", "distribuidor", "compensation plan", "plan de compensación", "ftc", "lawsuit", "demanda", "acquisition", "adquisición", "launch", "lanzamiento", "market", "mercado", "ceo", "revenue", "ingresos", "regulator", "regulador", "pyramid", "pirámide"];

const strip = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const tag = (b: string, t: string) => b.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, "i"))?.[1];

export function canonicalUrl(u: string) {
  try {
    const x = new URL(u.trim()); x.hash = "";
    [...x.searchParams.keys()].filter((k) => /^utm_|^fbclid$|^gclid$/i.test(k)).forEach((k) => x.searchParams.delete(k));
    x.hostname = x.hostname.replace(/^www\./, "").toLowerCase();
    return x.toString().replace(/\/$/, "");
  } catch { return null; }
}
export const normTitle = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const fingerprint = (url: string, title: string) => createHash("sha256").update(`${canonicalUrl(url) ?? url}|${normTitle(title)}`).digest("hex");
export const titleFingerprint = (title: string) => createHash("sha256").update(`title|${normTitle(title)}`).digest("hex");

export function parseFeed(xml: string): Item[] {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  return blocks.slice(0, MAX_ITEMS).map((b) => {
    const link = tag(b, "link") ?? b.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "";
    return { title: strip(tag(b, "title") ?? ""), url: strip(link), published: strip(tag(b, "pubDate") ?? tag(b, "published") ?? tag(b, "updated") ?? "") || undefined, text: strip(tag(b, "description") ?? tag(b, "summary") ?? tag(b, "content") ?? "").slice(0, 4000) };
  }).filter((i) => i.title && canonicalUrl(i.url));
}

/** Rule-based relevance, 0–100. No AI cost. */
export function relevance(it: Item, companyNames: string[]) {
  const hay = normTitle(`${it.title} ${it.text}`);
  let s = 0;
  for (const k of KEYWORDS) if (hay.includes(normTitle(k))) s += 12;
  for (const n of companyNames) if (n.length > 2 && hay.includes(normTitle(n))) s += 30;
  return Math.min(100, s);
}

export async function matchEntities(db: Admin, it: Item) {
  const [{ data: cos }, { data: doms }, { data: ctry }] = await Promise.all([
    db.from("companies").select("id,legal_name,trade_name"),
    db.from("company_domains").select("company_id,normalized_domain,status"),
    db.from("countries").select("id,iso_code,name_en,name_es"),
  ]);
  const hay = ` ${normTitle(`${it.title} ${it.text}`)} `;
  const host = (() => { try { return new URL(it.url).hostname.replace(/^www\./, ""); } catch { return ""; } })();
  const companies = (cos ?? []).filter((c) => [c.legal_name, c.trade_name].some((n) => n && n.length > 2 && hay.includes(` ${normTitle(n)} `))).map((c) => ({ id: c.id, name: c.trade_name ?? c.legal_name, why: "name" }));
  for (const d of doms ?? []) if (d.status !== "rejected" && host && (host === d.normalized_domain || host.endsWith(`.${d.normalized_domain}`)) && !companies.some((c) => c.id === d.company_id)) {
    const c = (cos ?? []).find((x) => x.id === d.company_id); if (c) companies.push({ id: c.id, name: c.trade_name ?? c.legal_name, why: "domain" });
  }
  const countries = (ctry ?? []).filter((c) => [c.name_en, c.name_es].some((n) => n.length > 3 && hay.includes(` ${normTitle(n)} `))).map((c) => ({ id: c.id, name: c.name_en, iso: c.iso_code }));
  return { companies, countries, companyNames: (cos ?? []).flatMap((c) => [c.legal_name, c.trade_name].filter(Boolean) as string[]) };
}

async function fetchText(url: string) {
  const r = await fetch(url, { headers: { "user-agent": "MLMGlobeMonitor/1.0 (+editorial monitoring)", accept: "application/rss+xml, application/atom+xml, text/html;q=0.8, */*;q=0.5" }, redirect: "follow" });
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).hostname}`);
  return { body: (await r.text()).slice(0, 2_000_000), type: r.headers.get("content-type") ?? "" };
}

/** Stores one detection. Dedup: exact fingerprint → duplicate; same title elsewhere → evidence on the existing story. Never creates or publishes articles. */
export async function storeDetection(db: Admin, itemId: string, checkId: string, it: Item, channel: "monitor" | "n8n") {
  const fp = fingerprint(it.url, it.title);
  const url = canonicalUrl(it.url)!;
  const { data: dup } = await db.from("watch_signals").select("id").eq("fingerprint", fp).maybeSingle();
  if (dup) return "duplicate" as const;
  const { data: same } = await db.from("watch_signals").select("id").eq("fingerprint", titleFingerprint(it.title)).maybeSingle();
  if (same) { await db.from("signal_evidence").upsert({ signal_id: same.id, watchlist_item_id: itemId, url, headline: it.title }, { onConflict: "signal_id,url", ignoreDuplicates: true }); return "duplicate" as const; }
  const ents = await matchEntities(db, it);
  const score = relevance(it, ents.companyNames);
  const observed = it.published && !Number.isNaN(Date.parse(it.published)) ? new Date(it.published).toISOString() : new Date().toISOString();
  const row = {
    watch_check_id: checkId, watchlist_item_id: itemId, headline: it.title.slice(0, 500), url, summary: it.text.slice(0, 600) || null,
    source_excerpt: it.text || null, fingerprint: fp, relevance_score: score, ingest_channel: channel, observed_at: observed,
    entity_suggestions: { companies: ents.companies, countries: ents.countries },
    company_id: ents.companies.length === 1 ? ents.companies[0].id : null,
    status: score < 12 ? ("discarded" as const) : ("new" as const),
    discard_reason: score < 12 ? "Automatic: below relevance threshold (kept for audit, restorable)" : null,
  };
  const { data: ins, error } = await db.from("watch_signals").insert(row as never).select("id").single();
  if (error) { if (error.code === "23505") return "duplicate" as const; throw new Error(error.message); }
  // title fingerprint row as evidence anchor (stored on evidence table, not a second signal)
  await db.from("signal_evidence").insert({ signal_id: ins.id, watchlist_item_id: itemId, url, headline: it.title });
  await db.from("watch_signals").update({ fingerprint: fp } as never).eq("id", ins.id);
  return score < 12 ? ("irrelevant" as const) : ("new" as const);
}

export async function runSource(db: Admin, src: { id: string; url: string; feed_url: string | null; content_hash: string | null; consecutive_failures: number }, attempt = 1) {
  const { data: run, error: re } = await db.from("monitoring_runs").insert({ watchlist_item_id: src.id, status: "running", attempt }).select("id").single();
  if (re) return { skipped: "already running" };
  const stats = { items_found: 0, new_items: 0, duplicates: 0, irrelevant_items: 0, errors: 0 };
  let status: "completed" | "failed" | "partially_completed" = "completed"; let msg: string | null = null;
  try {
    const { body, type } = await fetchText(src.feed_url ?? src.url);
    const isFeed = /xml|rss|atom/i.test(type) || /^\s*<\?xml|<rss|<feed/i.test(body.slice(0, 500));
    let items: Item[] = [];
    if (isFeed) items = parseFeed(body);
    else {
      const text = strip(body).slice(0, 20000);
      const hash = createHash("sha256").update(text).digest("hex");
      if (hash !== src.content_hash) {
        if (src.content_hash) items = [{ title: `Page changed: ${strip(tag(body, "title") ?? src.url).slice(0, 200)}`, url: src.url, text: text.slice(0, 4000) }];
        await db.from("watchlist_items").update({ content_hash: hash } as never).eq("id", src.id);
      }
    }
    stats.items_found = items.length;
    const { data: check, error: ce } = await db.from("watch_checks").insert({ watchlist_item_id: src.id, result: items.length ? "findings" : "no_findings", notes: `Automated run ${run.id}` } as never).select("id").single();
    if (ce) throw new Error(ce.message);
    for (const it of items) {
      try {
        const r = await storeDetection(db, src.id, check.id, it, "monitor");
        if (r === "new") stats.new_items++; else if (r === "duplicate") stats.duplicates++; else stats.irrelevant_items++;
      } catch (e) { stats.errors++; msg = (e as Error).message; status = "partially_completed"; }
    }
    await db.from("watchlist_items").update({ last_success_at: new Date().toISOString(), last_error: msg, consecutive_failures: 0, items_detected: (await db.from("watch_signals").select("id", { count: "exact", head: true }).eq("watchlist_item_id", src.id)).count ?? 0 } as never).eq("id", src.id);
  } catch (e) {
    status = "failed"; msg = (e as Error).message.slice(0, 500); stats.errors++;
    await db.from("watchlist_items").update({ last_error: msg, consecutive_failures: src.consecutive_failures + 1 } as never).eq("id", src.id);
  }
  await db.from("monitoring_runs").update({ ...stats, status, error_message: msg, completed_at: new Date().toISOString() }).eq("id", run.id);
  return { status, ...stats, error: msg };
}

/** One bounded, single-flight scheduled pass. */
export async function tick(db: Admin, onlyId?: string) {
  const holder = crypto.randomUUID();
  const { data: ok } = await db.rpc("acquire_monitor_lease" as never, { p_holder: holder, p_seconds: 240 } as never);
  if (!ok) return { skipped: "another run is in progress" };
  try {
    let q = db.from("watchlist_items").select("id,url,feed_url,content_hash,consecutive_failures,next_due_at")
      .eq("status", "active").eq("requires_subscription", false).eq("blocks_automation", false).lt("consecutive_failures", MAX_FAILURES);
    q = onlyId ? q.eq("id", onlyId) : q.or(`next_due_at.is.null,next_due_at.lte.${new Date().toISOString()}`).order("next_due_at", { ascending: true, nullsFirst: true }).limit(BATCH);
    const { data: due, error } = await q;
    if (error) throw new Error(error.message);
    const results = [];
    for (const s of due ?? []) results.push({ id: s.id, ...(await runSource(db, s as never)) });
    return { processed: results.length, results };
  } finally {
    await db.rpc("release_monitor_lease" as never, { p_holder: holder } as never);
  }
}
