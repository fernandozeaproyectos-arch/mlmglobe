// Automatic routine drafting (service role, called after the scheduled monitoring tick).
// Hard limits: 1 attempt per hour, 24 per 24 h, one attempt per story ever, no retries.
// Creates a DRAFT only; autoPublish then applies every existing safeguard unchanged.
import type { SupabaseClient } from "@supabase/supabase-js";
import { draftHtml, groundDraft } from "./grounding";
import { buildBrief, freshness, isDuplicateEvent } from "./brief";
import { INDUSTRY_KEYWORDS, isGenericName, normTitle } from "./pipeline";

const STRONG_INDUSTRY = INDUSTRY_KEYWORDS.filter((k) => !["distributor", "distribuidor", "pyramid", "pirámide"].includes(k));
/** Strong relevance before any brief: a non-generic matched company named in the story, or a strong direct-selling term. */
export function strongRelevance(text: string, companyNames: string[]) {
  const hay = ` ${normTitle(text)} `;
  const has = (n: string) => normTitle(n).length > 2 && hay.includes(` ${normTitle(n)} `);
  return companyNames.some((n) => n && !isGenericName(n) && has(n)) || STRONG_INDUSTRY.some(has);
}
import { SENSITIVE_KINDS, evidencePackage, evidenceReadiness, type EvidenceRecord } from "./evidence";

type Db = SupabaseClient;
const AUTHOR_SLUG = "mlm-globe-editorial";
export const HOURLY_MAX = 2; // max eligible articles per hourly run (a maximum, not a quota)
const DAILY_MAX = 24;

/** A specific, identifiable story: not a page-change snapshot, and a URL that points below the site root. */
export function isRealStory(headline: string, url: string | null) {
  if (/^page changed:/i.test(headline.trim())) return false;
  if (!url) return false;
  try { const u = new URL(url); return u.pathname.replace(/\/+$/, "").length > 1; } catch { return false; }
}

export async function autoDraftOnce(db: Db) {
  const since = (ms: number) => new Date(Date.now() - ms).toISOString();
  const count = async (ms: number) => (await db.from("editorial_events").select("id", { count: "exact", head: true }).eq("event_type", "AUTO_DRAFT_ATTEMPT").gte("occurred_at", since(ms))).count ?? 0;
  if ((await count(55 * 60_000)) >= HOURLY_MAX) return { skipped: "hourly limit reached" };
  if ((await count(24 * 3600_000)) >= DAILY_MAX) return { skipped: "daily limit reached" };
  const { data: author } = await db.from("authors").select("id").eq("slug", AUTHOR_SLUG).eq("active", true).maybeSingle();
  if (!author) return { skipped: "MLM Globe Editorial author not active" };

  const { data: cands } = await db.from("watch_signals")
    .select("id,company_id,headline,url,summary,source_excerpt,relevance_score,requires_legal_review,observed_at,watchlist_items!inner(label,tier,kind,status,verification_status,verified_by,verified_at,source_type_on_conversion,source_language)")
    .eq("status", "new").eq("priority", "routine").eq("relevance_label", "relevant").eq("requires_legal_review", false)
    .is("article_id", null).is("draft_generated_at", null)
    // Newest real announcement first (priority only; dates are never changed), then relevance.
    .order("observed_at", { ascending: false, nullsFirst: false }).order("relevance_score", { ascending: false }).limit(50);
  const { data: tried } = await db.from("editorial_events").select("signal_id").in("event_type", ["AUTO_DRAFT_ATTEMPT", "AUTO_LEAD_STALE", "AUTO_LEAD_NO_DATE", "AUTO_LEAD_DUPLICATE"]).not("signal_id", "is", null);
  const triedIds = new Set((tried ?? []).map((t) => t.signal_id as string));

  type W = { label: string; tier: string; kind: string; status: string; verification_status: string; source_type_on_conversion: string | null; source_language: string | null; verified_by: string | null; verified_at: string | null };
  for (const s of (cands ?? []) as unknown as { id: string; company_id: string | null; headline: string; url: string | null; summary: string | null; source_excerpt: string | null; relevance_score: number | null; observed_at: string | null; watchlist_items: W }[]) {
    const w = s.watchlist_items;
    if (triedIds.has(s.id) || !isRealStory(s.headline, s.url)) continue;
    if (w.status !== "active" || w.verification_status !== "verified" || w.tier === "tier_e") continue;
    if (SENSITIVE_KINDS.has(w.kind)) continue; // sensitive/legal: left for editors (full documents not fetched in this phase)
    // Top-two-tier sources: save the full original article first (existing safe retrieval). Failure only means no fast track.
    if (["tier_a", "tier_b"].includes(w.tier)) {
      const { retrieveEvidence } = await import("./evidence.server");
      await retrieveEvidence(db as never, s.id).catch(() => null);
    }
    const { data: evRows } = await db.from("source_evidence").select("evidence_kind,authority,url,canonical_url,title,extraction_status,body_text,content_format,published_at").eq("signal_id", s.id);
    const records = [...((evRows ?? []) as unknown as EvidenceRecord[])];
    const excerpt = (s.source_excerpt ?? s.summary ?? "").trim();
    if (!records.some((r) => r.evidence_kind === "discovery_excerpt") && excerpt) records.push({ evidence_kind: "discovery_excerpt", authority: "discovery_only", url: s.url ?? "", canonical_url: s.url ?? "", title: s.headline, extraction_status: "ok", body_text: excerpt, content_format: "feed" } as EvidenceRecord);
    if (!evidenceReadiness(records, false).generateAllowed) continue;
    // Freshness gate (source publication date only, never ingestion date). Stale/unknown leads stay for editors.
    const pub = (records.find((r) => r.evidence_kind === "full_source") as { published_at?: string | null } | undefined)?.published_at ?? null;
    const fresh = freshness(pub);
    if (fresh === "stale" || fresh === "unknown") {
      await db.from("editorial_events").insert({ event_type: fresh === "stale" ? "AUTO_LEAD_STALE" : "AUTO_LEAD_NO_DATE", signal_id: s.id, details: { published_at: pub, needs: "editor review", ai_calls: 0 } } as never);
      continue;
    }
    // Duplicate A: the exact source URL already produced an article.
    if (s.url) {
      const { count: dupUrl } = await db.from("watch_signals").select("id", { count: "exact", head: true }).eq("url", s.url).not("article_id", "is", null);
      if (dupUrl) { await db.from("editorial_events").insert({ event_type: "AUTO_LEAD_DUPLICATE", signal_id: s.id, details: { reason: "source URL already used" } } as never); continue; }
    }
    const source = evidencePackage(records).text;
    if (source.length < 80) continue;

    // Relevance gate before any brief/draft: unrelated wire notices are dismissed via the existing irrelevant-lead workflow.
    let coNames: string[] = [];
    if (s.company_id) { const { data: co } = await db.from("companies").select("legal_name,trade_name").eq("id", s.company_id).maybeSingle(); const c = co as { legal_name: string; trade_name: string | null } | null; coNames = [c?.trade_name ?? "", c?.legal_name ?? ""].filter(Boolean); }
    if (!strongRelevance(`${s.headline} ${source}`, coNames)) {
      await db.from("watch_signals").update({ relevance_label: "low" } as never).eq("id", s.id);
      await db.from("editorial_events").insert({ event_type: "AUTO_LEAD_IRRELEVANT", signal_id: s.id, details: { reason: "no matched company and no strong direct-selling term", ai_calls: 0 } } as never);
      continue;
    }
    // Selected. Record the attempt first: counts toward limits and prevents any second attempt. Zero AI calls.
    await db.from("editorial_events").insert({ event_type: "AUTO_DRAFT_ATTEMPT", signal_id: s.id, details: { headline: s.headline, source: w.label, relevance: s.relevance_score, ai_calls: 0, writer: "deterministic_brief" } } as never);
    try {
      const fullRec = records.find((r) => r.evidence_kind === "full_source") as { published_at?: string | null; body_text?: string | null } | undefined;
      let subject: string | null = null;
      if (s.company_id) { const { data: co } = await db.from("companies").select("legal_name,trade_name").eq("id", s.company_id).maybeSingle(); subject = (co as { trade_name: string | null; legal_name: string } | null)?.trade_name ?? (co as { legal_name: string } | null)?.legal_name ?? null; }
      const brief = buildBrief({ headline: s.headline, label: w.label, subject, text: fullRec?.body_text ?? source, published: fullRec?.published_at ?? null });
      // Not enough substantive facts: no draft is made; the lead stays in the inbox for an editor (never an AI fallback).
      if (!brief) { await db.from("editorial_events").insert({ event_type: "AUTO_BRIEF_INSUFFICIENT", signal_id: s.id, details: { reason: "fewer than 2 substantive facts, or no safe original headline", needs: "editor review" } } as never); return { skipped: "insufficient facts; left for editor review", signal: s.id }; }
      // Duplicate B/C: same company + same event already produced an article in the last 14 days.
      if (s.company_id) {
        const { data: prior } = await db.from("article_companies").select("articles!inner(title,body_html,created_at)").eq("company_id", s.company_id).gte("articles.created_at", since(14 * 86400_000)).limit(50);
        const rows = ((prior ?? []) as unknown as { articles: { title: string; body_html: string | null } }[]).map((r) => ({ title: r.articles.title, body: (r.articles.body_html ?? "").replace(/<[^>]+>/g, " ") }));
        if (isDuplicateEvent(brief.title, brief.body_paragraphs.slice(2, -1), rows)) {
          await db.from("editorial_events").insert({ event_type: "AUTO_LEAD_DUPLICATE", signal_id: s.id, details: { reason: "same company and same event already covered" } } as never);
          return { skipped: "duplicate event", signal: s.id };
        }
      }
      const g = groundDraft(brief, `${s.headline} ${source} ${w.label}`);
      const slug = `${g.title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90)}-${Math.random().toString(36).slice(2, 7)}`;
      const { data: id, error } = await db.rpc("engine_auto_create_draft" as never, {
        p_signal: s.id, p_author: author.id, p_title: g.title.slice(0, 200), p_dek: g.dek.slice(0, 400) || null,
        p_body: draftHtml(g, "en"), p_slug: slug, p_seo_title: g.seo_title, p_seo_description: g.seo_description,
      } as never);
      if (error || !id) throw new Error(error?.message ?? "Could not create the draft.");
      const articleId = id as unknown as string;
      await db.from("editorial_events").insert({ event_type: "AUTO_DRAFT_CREATED", signal_id: s.id, article_id: articleId, details: { removed_paragraphs: g.removed, to_verify: g.open_questions.length } } as never);
      // Provenance: the exact originating article becomes the main source. Verified only because its MLMGlobe
      // News source is already verified (checked above); never upgraded otherwise.
      if (s.url) {
        let host = ""; try { host = new URL(s.url).hostname.replace(/^www\./, "").toLowerCase(); } catch { /* invalid */ }
        const full = records.find((r) => r.evidence_kind === "full_source") as { published_at?: string | null } | undefined;
        const type = w.source_type_on_conversion ?? ({ company_newsroom: "newsroom", regulator: "regulator", media_outlet: "media" } as Record<string, string>)[w.kind] ?? "other";
        const inherit = w.verification_status === "verified" && !!w.verified_by && !!w.verified_at;
        // Link the source to the story's single company so the database's verified-domain check can run (unchanged rule).
        const { data: cos } = await db.from("article_companies").select("company_id").eq("article_id", articleId);
        const companyId = (cos ?? []).length === 1 ? ((cos as { company_id: string }[])[0]?.company_id ?? null) : null;
        const { data: src, error: se } = await db.from("sources").insert({
          url: s.url, normalized_hostname: host, company_id: companyId, publication_name: w.label, source_title: s.headline.slice(0, 300), source_type: type, tier: w.tier,
          published_date: (full?.published_at ?? s.observed_at ?? "").slice(0, 10) || null, source_language: w.source_language ?? "en",
          // Inherits the News source's existing human verification (same reviewer and date); never a new or invented review.
          verification_status: inherit ? "verified" : "unverified", verified_by: inherit ? w.verified_by : null, verified_at: inherit ? w.verified_at : null,
          internal_notes: `AUTOMATED provenance from MLMGlobe News source "${w.label}" (signal ${s.id}). ${inherit ? "Verification inherited from that News source's existing editor verification; this article URL was not separately reviewed by a human." : "Not verified."}`,
        } as never).select("id").single();
        const ps = se ? { error: se } : await db.rpc("set_article_primary_source" as never, { p_article_id: articleId, p_source_id: (src as { id: string }).id } as never);
        await db.from("editorial_events").insert({ event_type: ps.error ? "AUTO_SOURCE_ATTACH_FAILED" : "AUTO_SOURCE_ATTACHED", signal_id: s.id, article_id: articleId, details: ps.error ? { error: ps.error.message.slice(0, 300) } : { url: s.url, source: w.label, tier: w.tier, verified: inherit, verification: inherit ? "inherited_from_news_source" : "none" } } as never);
      }
      // Image (before the publication check): reuse an already-approved image from this company's own published coverage
      // when the story has exactly one company. Rights/sizes are re-checked by media_publication_problems; otherwise the
      // existing topic/site fallback rules apply unchanged. Never downloads, generates or invents an image.
      {
        const { data: cos2 } = await db.from("article_companies").select("company_id").eq("article_id", articleId);
        if ((cos2 ?? []).length === 1) {
          const { data: prior } = await db.from("article_companies").select("articles!inner(featured_image_id,state,published_at)")
            .eq("company_id", (cos2 as { company_id: string }[])[0]!.company_id).eq("articles.state", "published").not("articles.featured_image_id", "is", null).limit(20);
          const ids = [...new Set(((prior ?? []) as unknown as { articles: { featured_image_id: string; published_at: string | null } }[])
            .sort((a, b) => (b.articles.published_at ?? "").localeCompare(a.articles.published_at ?? "")).map((r) => r.articles.featured_image_id))];
          for (const mid of ids) {
            const { data: probs } = await db.rpc("media_publication_problems", { p_media: mid, p_lang: "en", p_alt_override: null } as never);
            if ((probs as string[] | null)?.length) continue;
            const { error: ie } = await db.from("articles").update({ featured_image_id: mid } as never).eq("id", articleId);
            await db.from("editorial_events").insert({ event_type: ie ? "AUTO_IMAGE_FAILED" : "AUTO_IMAGE_REUSED", article_id: articleId, details: ie ? { error: ie.message.slice(0, 300) } : { media_id: mid, basis: "approved image from this company's published coverage" } } as never);
            break;
          }
        }
      }
      const { autoPublish } = await import("./autopublish.server");
      const auto = await autoPublish(db, articleId).catch((e) => ({ outcome: "needs_editorial_review", reasons: [(e as Error).message], state: "draft" }));
      return { drafted: s.id, articleId, auto };
    } catch (e) {
      const msg = (e as Error).message.slice(0, 300);
      await db.from("editorial_events").insert({ event_type: "AUTO_DRAFT_FAILED", signal_id: s.id, details: { error: msg } } as never);
      return { failed: s.id, error: msg };
    }
  }
  return { skipped: "no eligible routine story" };
}
