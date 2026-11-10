// Full-source evidence retrieval (server only, service-role writes after the caller's role was checked).
// Deterministic: HTTP fetch + parsing only. Never calls AI, never edits articles, never triggers generation.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { canonicalUrl } from "./pipeline";
import { LIMITS, authorityFor, extractHtml, relatedDocuments, robotsAllows, lostArticlePath, wwwVariant, type ExtractionStatus, type Extracted } from "./evidence";

const UA = "MLMGlobeEditorialBot/1.0 (+editorial evidence retrieval)";
const hash = (t: string) => createHash("sha256").update(t.replace(/\s+/g, " ").trim()).digest("hex");
type Fetched = { ok: true; url: string; type: string; bytes: Uint8Array } | { ok: false; status: ExtractionStatus; error: string };

const robotsCache = new Map<string, string | null>();
async function robotsFor(u: URL) {
  if (robotsCache.has(u.origin)) return robotsCache.get(u.origin)!;
  let txt: string | null = null;
  try { const r = await fetch(`${u.origin}/robots.txt`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(8000) }); if (r.ok && /text\/plain/i.test(r.headers.get("content-type") ?? "")) txt = (await r.text()).slice(0, 200_000); } catch { /* unknown robots = allowed */ }
  robotsCache.set(u.origin, txt); return txt;
}

export async function fetchSource(url: string): Promise<Fetched> {
  let u: URL; try { u = new URL(url); } catch { return { ok: false, status: "parse_failed", error: "Invalid URL." }; }
  if (!robotsAllows(await robotsFor(u), u.pathname)) return { ok: false, status: "robots_blocked", error: "robots.txt disallows this path." };
  let r: Response;
  const get = (x: URL | string) => fetch(x, { headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.5" }, redirect: "follow", signal: AbortSignal.timeout(LIMITS.TIMEOUT_MS) });
  try { r = await fetch(u, { headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.5" }, redirect: "follow", signal: AbortSignal.timeout(LIMITS.TIMEOUT_MS) }); }
  catch (e) { return { ok: false, status: "network_error", error: (e as Error).message.slice(0, 200) }; }
  // A bare-domain redirect to the homepage: try the site's own www/non-www address once; never accept the homepage as the article.
  if (lostArticlePath(u.toString(), r.url)) {
    try { r = await get(wwwVariant(u.toString())); } catch (e) { return { ok: false, status: "network_error", error: (e as Error).message.slice(0, 200) }; }
    if (lostArticlePath(u.toString(), r.url)) return { ok: false, status: "parse_failed", error: "CANONICAL_URL_NOT_ARTICLE: the article URL redirects to the homepage." };
  }
  if (r.status === 401) return { ok: false, status: "login_required", error: "HTTP 401" };
  if (r.status === 402) return { ok: false, status: "paywalled", error: "HTTP 402" };
  if (r.status === 403 || r.status === 429) return { ok: false, status: "anti_bot", error: `HTTP ${r.status}` };
  if (!r.ok) return { ok: false, status: "network_error", error: `HTTP ${r.status}` };
  const len = Number(r.headers.get("content-length") ?? 0);
  if (len > LIMITS.MAX_BYTES) return { ok: false, status: "too_large", error: `${len} bytes` };
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.byteLength > LIMITS.MAX_BYTES) return { ok: false, status: "too_large", error: `${buf.byteLength} bytes` };
  return { ok: true, url: r.url || u.toString(), type: r.headers.get("content-type") ?? "", bytes: buf };
}

async function pdfText(bytes: Uint8Array) {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  if (pdf.numPages > LIMITS.MAX_PDF_PAGES) throw new Error(`PDF has ${pdf.numPages} pages (limit ${LIMITS.MAX_PDF_PAGES}).`);
  const { text } = await extractText(pdf, { mergePages: true });
  return (Array.isArray(text) ? text.join("\n") : text).slice(0, LIMITS.MAX_TEXT);
}

type Parsed = { status: ExtractionStatus; error?: string; format: "html" | "pdf"; ex: Partial<Extracted> & { canonical: string } };
async function parse(f: Fetched & { ok: true }, fallbackTitle: string): Promise<Parsed> {
  const isPdf = /application\/pdf/i.test(f.type) || (f.bytes[0] === 0x25 && f.bytes[1] === 0x50 && f.bytes[2] === 0x44 && f.bytes[3] === 0x46);
  if (isPdf) {
    try { const text = await pdfText(f.bytes); return text.length < 200 ? { status: "parse_failed", error: "PDF has no extractable text (scanned?).", format: "pdf", ex: { canonical: f.url } } : { status: "ok", format: "pdf", ex: { canonical: f.url, text, title: fallbackTitle } }; }
    catch (e) { return { status: "parse_failed", error: (e as Error).message.slice(0, 200), format: "pdf", ex: { canonical: f.url } }; }
  }
  if (!/html|xml|text\/plain/i.test(f.type)) return { status: "unsupported_format", error: `Unsupported content type: ${f.type || "unknown"}`, format: "html", ex: { canonical: f.url } };
  const ex = extractHtml(new TextDecoder().decode(f.bytes), f.url);
  return { status: ex.status, ...(ex.error ? { error: ex.error } : {}), format: "html", ex };
}

type Sb = SupabaseClient;
async function insertEvidence(sb: Sb, row: Record<string, unknown>) {
  // Dedup: (signal, kind, canonical URL) and (signal, content hash) are unique; an existing record is kept, never overwritten.
  const { data, error } = await sb.from("source_evidence" as never).insert(row as never).select("id").maybeSingle();
  if (!error) return { id: (data as { id: string } | null)?.id ?? null, duplicate: false };
  if ((error as { code?: string }).code === "23505") return { id: null, duplicate: true };
  throw new Error(error.message);
}

/** Retrieves full primary source + up to LIMITS.MAX_RELATED directly linked first-party documents for one detection. */
export async function retrieveEvidence(sb: Sb, signalId: string, options: { related?: boolean } = {}) {
  const { data: s, error } = await sb.from("watch_signals").select("id,url,headline,summary,source_excerpt,observed_at,watchlist_item_id,watchlist_items(kind,source_type_on_conversion,tier,label,url)").eq("id", signalId).maybeSingle();
  if (error || !s) throw new Error(error?.message ?? "Detection not found.");
  if (!s.url) throw new Error("This detection has no source URL.");
  const w = s.watchlist_items as unknown as { kind: string; source_type_on_conversion: string | null; tier: string | null; label: string; url: string } | null;
  if (w?.tier === "tier_e") throw new Error("Tier E sources are leads only; full-source evidence is not retrieved for them.");

  const { data: existing } = await sb.from("source_evidence" as never).select("id,evidence_kind,extraction_status,retrieved_at,canonical_url").eq("signal_id", signalId);
  const ex = (existing ?? []) as { id: string; evidence_kind: string; extraction_status: string; retrieved_at: string; canonical_url: string }[];
  const prevFull = ex.find((e) => e.evidence_kind === "full_source");
  const badPrev = !!prevFull && lostArticlePath(s.url, prevFull.canonical_url); // homepage saved as the article: replace it
  if (prevFull && !badPrev && Date.now() - Date.parse(prevFull.retrieved_at) < LIMITS.COOLDOWN_HOURS * 3600_000)
    return { skipped: `Full-source retrieval already ran at ${prevFull.retrieved_at}; retry allowed after ${LIMITS.COOLDOWN_HOURS} hours.`, created: 0, duplicates: 0, results: [] as { url: string; kind: string; status: string }[] };

  const base = { signal_id: s.id, watchlist_item_id: s.watchlist_item_id, source_type: w?.source_type_on_conversion ?? null, tier: w?.tier ?? null };
  const results: { url: string; kind: string; status: string; error?: string }[] = []; let created = 0; let duplicates = 0;
  const canon = (u: string) => canonicalUrl(u) ?? u;

  // 1. Preserve the discovery excerpt as its own record (never replaced by full evidence).
  const excerpt = (s.source_excerpt ?? s.summary ?? "").trim();
  if (excerpt && !ex.some((e) => e.evidence_kind === "discovery_excerpt")) {
    const r = await insertEvidence(sb, { ...base, evidence_kind: "discovery_excerpt", authority: "discovery_only", url: s.url, canonical_url: canon(s.url), title: s.headline, publisher: w?.label ?? null, published_at: s.observed_at, content_format: "feed", body_text: excerpt, content_hash: hash(`excerpt:${excerpt}`), extraction_status: "ok" });
    r.duplicate ? duplicates++ : created++; results.push({ url: s.url, kind: "discovery_excerpt", status: r.duplicate ? "duplicate" : "ok" });
  }

  // 2. Primary page.
  const f = await fetchSource(s.url);
  const p: Parsed = f.ok ? await parse(f, s.headline) : { status: f.status, error: f.error, format: "html", ex: { canonical: s.url } };
  const usable = p.status === "ok" || p.status === "partial";
  const text = usable ? p.ex.text ?? "" : null;
  const fullRow = {
    ...base, evidence_kind: "full_source", authority: authorityFor("full_source", w?.source_type_on_conversion), url: s.url, canonical_url: canon(p.ex.canonical),
    title: p.ex.title ?? s.headline, publisher: p.ex.publisher ?? w?.label ?? null, published_at: p.ex.published ?? null, source_updated_at: p.ex.modified ?? null,
    content_format: p.format, body_text: text, content_hash: text ? hash(text) : null, headings: p.ex.headings ?? [], quotes: p.ex.quotes ?? [],
    links: (p.ex.links ?? []).slice(0, 100), extraction_status: p.status, extraction_error: p.error ?? null,
  };
  let parentId: string | null = null;
  if (prevFull && (badPrev || !["ok", "partial"].includes(prevFull.extraction_status))) {
    // A previous failure (older than the cooldown) is replaced by the new attempt; successful evidence is never overwritten.
    const { error: ue } = await sb.from("source_evidence" as never).update({ ...fullRow, retrieved_at: new Date().toISOString() } as never).eq("id", prevFull.id);
    if (ue) throw new Error(ue.message); parentId = prevFull.id; created++;
  } else if (prevFull) { parentId = prevFull.id; duplicates++; }
  else { const r = await insertEvidence(sb, fullRow); parentId = r.id; r.duplicate ? duplicates++ : created++; }
  results.push({ url: s.url, kind: "full_source", status: p.status, ...(p.error ? { error: p.error } : {}) });

  // 3. Directly linked first-party documents (depth 1, conservative limit). Only from a usable primary page.
  if (usable && parentId && options.related !== false) {
    const docs = relatedDocuments(p.ex.links ?? [], p.ex.canonical);
    for (const d of docs) {
      if (ex.some((e) => e.canonical_url === canon(d.url))) { duplicates++; results.push({ url: d.url, kind: "related_document", status: "duplicate" }); continue; }
      const df = await fetchSource(d.url);
      const dp: Parsed = df.ok ? await parse(df, d.text || d.url) : { status: df.status, error: df.error, format: /\.pdf/i.test(d.url) ? "pdf" : "html", ex: { canonical: d.url } };
      const dt = dp.status === "ok" || dp.status === "partial" ? dp.ex.text ?? "" : null;
      const r = await insertEvidence(sb, {
        ...base, parent_evidence_id: parentId, evidence_kind: "related_document", authority: authorityFor("related_document", w?.source_type_on_conversion),
        url: d.url, canonical_url: canon(dp.ex.canonical), title: dp.ex.title && dp.format === "html" ? dp.ex.title : d.text || null, publisher: dp.ex.publisher ?? w?.label ?? null,
        published_at: dp.ex.published ?? null, source_updated_at: dp.ex.modified ?? null, content_format: dp.format, body_text: dt, content_hash: dt ? hash(dt) : null,
        headings: dp.ex.headings ?? [], quotes: dp.ex.quotes ?? [], links: [], extraction_status: dp.status, extraction_error: dp.error ?? null,
      });
      r.duplicate ? duplicates++ : created++; results.push({ url: d.url, kind: "related_document", status: r.duplicate ? "duplicate" : dp.status, ...(dp.error ? { error: dp.error } : {}) });
    }
  }
  return { skipped: null as string | null, created, duplicates, results };
}
