import { WRITER_MODEL } from "./writer.server";
import { retryAllowed, sourceRetryAllowed } from "./continuity";
import { verifiedWireRelease, wirePlatform } from "./wire";
// Automatic News (service role, called after each scheduled monitoring tick, every 30 minutes).
// Existing gates run before deterministic fact extraction; all languages use the same structured fact sheet.
// No AI calls, paid translation APIs, retries or AI credit consumption.
// Drafts go through autoPublish with every existing safeguard; sensitive types always stay for an editor.
import type { SupabaseClient } from "@supabase/supabase-js";
import { draftHtml, groundDraft, type Draft } from "./grounding";
import { isLowRiskSecondary, sufficiency, eventKey, sameStoryEvent, eventType, freshness, freshnessDays, isGenericTitle, REVIEW_TYPES, coverFor } from "./brief";
import { INDUSTRY_KEYWORDS, isGenericName, normTitle } from "./pipeline";
import { SENSITIVE_KINDS, evidencePackage, evidenceReadiness, titleMatches, urlDate, type EvidenceRecord } from "./evidence";

const STRONG_INDUSTRY = INDUSTRY_KEYWORDS.filter((k) => !["distributor", "distribuidor", "pyramid", "pirámide"].includes(k));
/** Strong relevance before drafting: a non-generic matched company named in the story, or a strong direct-selling term. */
export function strongRelevance(text: string, companyNames: string[]) {
  const hay = ` ${normTitle(text)} `;
  const has = (n: string) => normTitle(n).length > 2 && hay.includes(` ${normTitle(n)} `);
  return companyNames.some((n) => n && !isGenericName(n) && has(n)) || STRONG_INDUSTRY.some(has);
}

type Db = SupabaseClient;
const AUTHOR_SLUG = "mlm-globe-editorial";
export const RUN_MAX = 2; // stories per 30-minute run (a maximum, not a quota)
// No daily credit budget or end date: each scheduled cycle can create new eligible stories.
export const COVERS = { corporate: "a1b2c3d4-0000-4000-8000-000000000001", industry: "a1b2c3d4-0000-4000-8000-000000000002" } as const;
const SKIP_EVENTS = ["AUTO_DRAFT_ATTEMPT", "AUTO_DRAFT_FAILED", "RSS_RULES_HOLD", "AUTO_LEAD_STALE", "AUTO_LEAD_NO_DATE", "AUTO_LEAD_DUPLICATE", "AUTO_BRIEF_INSUFFICIENT", "SOURCE_INPUT_TOO_LARGE", "AUTO_SOURCE_ATTEMPT", "AUTO_SOURCE_FAILED"];
// The seven Direct Selling News leads held on 2026-10-10 only because the URL date was not read (one-time reopen; new holds carry rule date_v2).
export const DATE_REOPEN = new Set(["15f21493-bbd2-4a37-8804-0a3e88ce56e5", "1eb050e3-db92-453c-800a-513e640f8abe", "ecb95af8-6f99-4536-a8d9-1066f6a0dfab", "1092692c-51e7-4fe5-afd9-26da453e70ac", "77167347-218d-48ce-8279-d1970d4f309a", "27e4a232-d538-4648-9afc-0c29dfcf842c", "676af538-e763-4020-972f-baf7d7036cb8"]);

/** A specific, identifiable story: not a page-change snapshot, and a URL that points below the site root. */
export function isRealStory(headline: string, url: string | null) {
  if (/^page changed:/i.test(headline.trim())) return false;
  if (!url) return false;
  try { const u = new URL(url); return u.pathname.replace(/\/+$/, "").length > 1; } catch { return false; }
}

const slugOf = (t: string) => `${t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90)}-${Math.random().toString(36).slice(2, 7)}`;

export async function autoDraftOnce(db: Db, options: { deadline?: number } = {}) {
  const since = (ms: number) => new Date(Date.now() - ms).toISOString();
  const quota = await db.from("editorial_events").select("id", { count: "exact", head: true }).eq("event_type", "AUTO_DRAFT_CREATED").gte("occurred_at", since(25 * 60_000));
  if (quota.error) throw new Error(quota.error.message);
  if ((quota.count ?? 0) >= RUN_MAX) return { skipped: "run limit reached" };
  const { data: author, error: authorError } = await db.from("authors").select("id").eq("slug", AUTHOR_SLUG).eq("active", true).maybeSingle();
  if (authorError) throw new Error(authorError.message);
  if (!author) throw new Error("MLM Globe Editorial author not active");
  const log = async (event_type: string, signal_id: string, details: Record<string, unknown>, article_id?: string) => {
    const { error } = await db.from("editorial_events").insert({ event_type, signal_id, article_id: article_id ?? null, details } as never);
    if (error) throw new Error(`Could not record ${event_type}: ${error.message}`);
  };

  const { data: cands, error: candidatesError } = await db.from("watch_signals")
    .select("id,company_id,headline,url,summary,source_excerpt,relevance_score,requires_legal_review,observed_at,watchlist_items!inner(label,tier,kind,status,verification_status,verified_by,verified_at,source_type_on_conversion,source_language)")
    .eq("status", "new").eq("priority", "routine").eq("relevance_label", "relevant").eq("requires_legal_review", false)
    .is("article_id", null).is("draft_generated_at", null)
    .order("observed_at", { ascending: false, nullsFirst: false }).order("relevance_score", { ascending: false }).limit(50);
  if (candidatesError) throw new Error(candidatesError.message);
  if (!cands?.length) return { skipped: "no eligible story" };
  const { data: tried, error: historyError } = await db.from("editorial_events").select("signal_id,event_type,details,occurred_at")
    .in("event_type", SKIP_EVENTS).in("signal_id", cands.map((candidate) => candidate.id))
    .order("occurred_at", { ascending: false }).limit(1000);
  if (historyError) throw new Error(historyError.message);
  // Wire leads held only for "no date" under the old provenance rule get one re-evaluation under the wire rule.
  const wireUrl = new Map((cands ?? []).map((c) => [(c as { id: string }).id, (c as { url: string | null }).url]));
  const rule = (t: { details: unknown }) => (t.details as { rule?: string } | null)?.rule;
  // New grammar may re-evaluate its own old holds without deleting the audit history.
  const currentHistory = (tried ?? []).filter((event) => {
    const details = event.details as { writer?: string; rule?: string; reason?: string } | null;
    if (["RSS_RULES_HOLD", "AUTO_DRAFT_ATTEMPT", "AUTO_DRAFT_FAILED"].includes(event.event_type) && details?.writer && details.writer !== WRITER_MODEL) return false;
    // Only reopen holds caused by the corrected rules; every other gate runs again.
    if (event.event_type === "AUTO_LEAD_DUPLICATE" && details?.rule !== "event_identity_v2" && details?.reason === "same company, event type and period already covered") return false;
    if (event.event_type === "AUTO_BRIEF_INSUFFICIENT" && details?.rule === "suff_v2" && details.reason === "no specific event") return false;
    return true;
  });
  const triedIds = new Set(currentHistory.filter((t) => !["AUTO_DRAFT_ATTEMPT", "AUTO_DRAFT_FAILED", "AUTO_SOURCE_ATTEMPT", "AUTO_SOURCE_FAILED"].includes(t.event_type) && !(t.event_type === "AUTO_LEAD_NO_DATE" && wireUrl.has(t.signal_id as string) &&
    ((!rule(t)) || (["secondary_v1", "date_v2"].includes(rule(t) ?? "") && DATE_REOPEN.has(t.signal_id as string)))) &&
    // One-time reopen: these seven were judged "insufficient" on the homepage text saved instead of the article (new holds carry rule extract_v1).
    !(t.event_type === "AUTO_BRIEF_INSUFFICIENT" && DATE_REOPEN.has(t.signal_id as string) &&
      (!rule(t) || (rule(t) === "extract_v1" && (t.details as { reason?: string } | null)?.reason === "fewer than 2 substantive facts")))).map((t) => t.signal_id as string));

  let inspected = 0;
  type W = { label: string; tier: string; kind: string; status: string; verification_status: string; source_type_on_conversion: string | null; source_language: string | null; verified_by: string | null; verified_at: string | null };
  for (const s of (cands ?? []) as unknown as { id: string; company_id: string | null; headline: string; url: string | null; summary: string | null; source_excerpt: string | null; relevance_score: number | null; observed_at: string | null; watchlist_items: W }[]) {
    // Leave room for one bounded primary-page request before the request deadline.
    if (Date.now() + 50_000 > (options.deadline ?? Infinity)) return { skipped: "cycle time budget reached" };
    const w = s.watchlist_items;
    const history = currentHistory.filter((event) => event.signal_id === s.id);
    if (triedIds.has(s.id) || !retryAllowed(history) || !sourceRetryAllowed(history) || !isRealStory(s.headline, s.url)) continue;
    if (w.status !== "active" || w.verification_status !== "verified" || w.tier === "tier_e") continue;
    if (SENSITIVE_KINDS.has(w.kind)) continue; // sensitive/legal sources: editors only
    // Relevance gate first (no network, no AI).
    let coNames: string[] = [];
    if (s.company_id) { const { data: co } = await db.from("companies").select("legal_name,trade_name").eq("id", s.company_id).maybeSingle(); const c = co as { legal_name: string; trade_name: string | null } | null; coNames = [c?.trade_name ?? "", c?.legal_name ?? ""].filter(Boolean); }
    if (!strongRelevance(`${s.headline} ${s.source_excerpt ?? s.summary ?? ""}`, coNames)) {
      await db.from("watch_signals").update({ relevance_label: "low" } as never).eq("id", s.id);
      await log("AUTO_LEAD_IRRELEVANT", s.id, { reason: "no matched company and no strong direct-selling term", ai_calls: 0 });
      continue;
    }
    // Duplicate A: exact source URL already produced an article.
    if (s.url) {
      const { count: dupUrl } = await db.from("watch_signals").select("id", { count: "exact", head: true }).eq("url", s.url).not("article_id", "is", null);
      if (dupUrl) { await log("AUTO_LEAD_DUPLICATE", s.id, { reason: "source URL already used" }); continue; }
    }
    // Duplicate B/C: same company and specific event subject; complete financial period when applicable.
    if (s.company_id) {
      const { data: prior } = await db.from("watch_signals").select("headline").eq("company_id", s.company_id).not("article_id", "is", null).gte("observed_at", since(30 * 86400_000)).limit(100);
      const key = eventKey(s.company_id, s.headline);
      if (eventType(s.headline) !== "other" && ((prior ?? []) as { headline: string }[]).some((p) => sameStoryEvent(s.headline, p.headline, coNames))) {
        await log("AUTO_LEAD_DUPLICATE", s.id, { reason: "same company, event type and specific subject already covered", key, rule: "event_identity_v2" }); continue;
      }
    }
    if (inspected++ >= 5) break; // bound external retrievals per pass; next half-hour continues the queue
    // Full source (tier A/B) then readiness.
    { // full article + source date for every non-E lead (secondary sources still go to an editor)
      const { retrieveEvidence } = await import("./evidence.server");
      await log("AUTO_SOURCE_ATTEMPT", s.id, { ai_calls: 0 });
      try { await retrieveEvidence(db as never, s.id, { related: false }); }
      catch (error) {
        await log("AUTO_SOURCE_FAILED", s.id, { error: (error as Error).message.slice(0, 300), ai_calls: 0 });
        continue;
      }
    }
    const { data: evRows, error: evidenceError } = await db.from("source_evidence").select("evidence_kind,authority,url,canonical_url,title,extraction_status,body_text,content_format,published_at").eq("signal_id", s.id);
    if (evidenceError) throw new Error(evidenceError.message);
    const records = [...((evRows ?? []) as unknown as EvidenceRecord[])];
    const excerpt = (s.source_excerpt ?? s.summary ?? "").trim();
    if (!records.some((r) => r.evidence_kind === "discovery_excerpt") && excerpt) records.push({ evidence_kind: "discovery_excerpt", authority: "discovery_only", url: s.url ?? "", canonical_url: s.url ?? "", title: s.headline, extraction_status: "ok", body_text: excerpt, content_format: "feed" } as EvidenceRecord);
    if (!evidenceReadiness(records, false).generateAllowed) {
      await log("AUTO_SOURCE_FAILED", s.id, { reason: "Full-source evidence not ready", ai_calls: 0 });
      continue;
    }
    const source = evidencePackage(records).text;
    // Freshness (source publication date only): 30 days for periodic financial information, 7 days otherwise.
    const type = eventType(s.headline);
    const fullRec = records.find((r) => r.evidence_kind === "full_source") as { published_at?: string | null; body_text?: string | null; canonical_url?: string | null; url?: string | null } | undefined;
    // Page metadata first; the article's own /YYYY/MM/DD/ URL only as fallback; disagreement goes to an editor.
    const uDate = fullRec ? (urlDate(fullRec.canonical_url) ?? urlDate(fullRec.url) ?? urlDate(s.url)) : null;
    if (fullRec?.published_at && uDate && Math.abs(Date.parse(fullRec.published_at) - Date.parse(uDate)) > 1.5 * 86400_000) {
      await log("EDITORIAL_REVIEW", s.id, { reasons: ["DATE_CONFLICT"], page_date: fullRec.published_at, url_date: uDate, rule: "date_v3", ai_calls: 0 });
      await log("AUTO_LEAD_NO_DATE", s.id, { rule: "date_v3", reason: "DATE_CONFLICT", ai_calls: 0 }); continue;
    }
    const pub = fullRec?.published_at ?? uDate;
    const dateSource = fullRec?.published_at ? "page_metadata" : uDate ? "canonical_url" : null;
    const fresh = freshness(pub, Date.now(), freshnessDays(type));
    if (fresh !== "fresh") { await log(fresh === "stale" ? "AUTO_LEAD_STALE" : "AUTO_LEAD_NO_DATE", s.id, { rule: "date_v3", published_at: pub, date_source: dateSource, window_days: freshnessDays(type), needs: "editor review", ai_calls: 0 }); continue; }
    // Sufficiency and input size before writing.
    const text = (fullRec?.body_text ?? source).trim();
    const pageTitle = (records.find((r) => r.evidence_kind === "full_source") as { title?: string | null } | undefined)?.title;
    if (fullRec && !titleMatches(pageTitle, s.headline)) { await log("AUTO_BRIEF_INSUFFICIENT", s.id, { rule: "extract_v1", reason: "page title does not match the candidate headline", page_title: pageTitle ?? null, needs: "editor review", ai_calls: 0 }); continue; }
    // Wire releases: identify the original issuer per release; the platform is never the author of the facts.
    const wire = verifiedWireRelease(s.url, text, coNames, pub);
    const suff = sufficiency(text, s.headline, coNames);
    if (!suff.ok) { await log("AUTO_BRIEF_INSUFFICIENT", s.id, { rule: "suff_v3", reason: suff.reasons.join("; "), details: suff.details, needs: "editor review", ai_calls: 0 }); continue; }
    const { MAX_INPUT_CHARS, WRITER_MODEL, writeEnglish, writeLocalized } = await import("./writer.server");
    if (text.length > MAX_INPUT_CHARS) { await log("SOURCE_INPUT_TOO_LARGE", s.id, { chars: text.length, limit_chars: MAX_INPUT_CHARS, needs: "editor review", ai_calls: 0 }); continue; }

    // Record attempts for bounded technical retries; only created canonical drafts consume the run quota.
    await log("AUTO_DRAFT_ATTEMPT", s.id, { headline: s.headline, source: w.label, type, writer: WRITER_MODEL, ...(wire ?? {}) });
    const calls: Record<string, unknown>[] = [];
    try {
      const en = await writeEnglish({ publication: w.label, url: s.url ?? "", headline: s.headline, published: pub, text, subjects: coNames });
      calls.push({ lang: "en", model: WRITER_MODEL, ...en.usage, retries: en.retries });
      const g = groundDraft(en.draft, `${s.headline} ${text} ${w.label}`);
      const { data: id, error } = await db.rpc("engine_auto_create_draft" as never, {
        p_signal: s.id, p_author: author.id, p_title: g.title.slice(0, 200), p_dek: g.dek.slice(0, 400) || null,
        p_body: draftHtml(g, "en"), p_slug: slugOf(g.title), p_seo_title: g.seo_title, p_seo_description: g.seo_description,
      } as never);
      if (error || !id) throw new Error(error?.message ?? "Could not create the draft.");
      const enId = id as unknown as string;
      // Publish independently of photo-provider availability; the media worker enriches the same article later.
      const cover = coverFor(type);
      await db.from("articles").update({ featured_image_id: cover } as never).eq("id", enId);
      await log("AUTO_DRAFT_CREATED", s.id, { removed_paragraphs: g.removed, to_verify: g.open_questions.length, cover }, enId);

      // Provenance: the exact originating article becomes the primary source (verification inherited only from a verified News source).
      let sourceId: string | null = null;
      const { data: cos } = await db.from("article_companies").select("company_id").eq("article_id", enId);
      const companyId = (cos ?? []).length === 1 ? ((cos as { company_id: string }[])[0]?.company_id ?? null) : null;
      if (s.url) {
        let host = ""; try { host = new URL(s.url).hostname.replace(/^www\./, "").toLowerCase(); } catch { /* invalid */ }
        const stype = w.source_type_on_conversion ?? ({ company_newsroom: "newsroom", regulator: "regulator", media_outlet: "media" } as Record<string, string>)[w.kind] ?? "other";
        const inherit = w.verification_status === "verified" && !!w.verified_by && !!w.verified_at && (!wirePlatform(s.url) || (!!wire && !!companyId));
        const asCorporate = !!wire && !!companyId;
        const { data: src, error: se } = await db.from("sources").insert({
          url: s.url, normalized_hostname: host, company_id: companyId, publication_name: asCorporate ? wire!.original_issuer : w.label, source_title: s.headline.slice(0, 300), source_type: asCorporate ? "company_statement" : stype, tier: asCorporate ? "tier_b" : w.tier,
          published_date: (pub ?? s.observed_at ?? "").slice(0, 10) || null, source_language: w.source_language ?? "en",
          verification_status: inherit ? "verified" : "unverified", verified_by: inherit ? w.verified_by : null, verified_at: inherit ? w.verified_at : null,
          internal_notes: `AUTOMATED provenance from MLMGlobe News source "${w.label}" (signal ${s.id}). ${asCorporate ? `VERIFIED_CORPORATE_RELEASE_VIA_WIRE: original_issuer=${wire!.original_issuer}; distribution_platform=${wire!.distribution_platform} (distributor only, not the author of the facts). ` : ""}${inherit ? "Verification inherited from that News source's existing editor verification; this article URL was not separately reviewed by a human." : "Not verified."}`,
        } as never).select("id").single();
        sourceId = (src as { id: string } | null)?.id ?? null;
        const ps = se ? { error: se } : await db.rpc("set_article_primary_source" as never, { p_article_id: enId, p_source_id: sourceId } as never);
        await log(ps.error ? "AUTO_SOURCE_ATTACH_FAILED" : "AUTO_SOURCE_ATTACHED", s.id, ps.error ? { error: ps.error.message.slice(0, 300) } : { url: s.url, tier: asCorporate ? "tier_b" : w.tier, verified: inherit, ...(asCorporate ? wire : {}) }, enId);
      }

      // ES and PT from the same fact sheet + English article. A failed language stays pending; EN is not blocked.
      const versions: { lang: "es" | "pt"; id: string; removed: number }[] = [];
      const pending: Record<string, string> = {};
      for (const lang of ["es", "pt"] as const) {
        try {
          const loc = await writeLocalized(lang, en.facts, { ...en.draft, body_paragraphs: g.body_paragraphs } as Draft, text);
          calls.push({ lang, model: WRITER_MODEL, ...loc.usage, retries: loc.retries });
          const lg = groundDraft(loc.draft, `${s.headline} ${text} ${w.label} ${g.title} ${g.dek} ${g.body_paragraphs.join(" ")} ${JSON.stringify(en.facts)}`);
          const { data: art, error: ae } = await db.from("articles").insert({
            article_language: lang, title: lg.title.slice(0, 200), dek: lg.dek.slice(0, 400) || null, body_html: draftHtml(lg, lang), slug: slugOf(lg.title),
            format: "news", nature: "editorial", state: "draft", author_id: author.id, featured_image_id: cover,
            seo_title: lg.seo_title.slice(0, 70) || null, seo_description: lg.seo_description.slice(0, 170) || null,
          } as never).select("id").single();
          if (ae || !art) throw new Error(ae?.message ?? "insert failed");
          const aid = (art as { id: string }).id;
          await db.from("translations").insert({ source_article_id: enId, target_article_id: aid } as never);
          if (companyId) await db.from("article_companies").insert({ article_id: aid, company_id: companyId, response_required: false } as never);
          if (sourceId) await db.rpc("set_article_primary_source" as never, { p_article_id: aid, p_source_id: sourceId } as never);
          versions.push({ lang, id: aid, removed: lg.removed });
        } catch (e) { pending[lang] = (e as Error).message.slice(0, 200); }
      }
      const totalCredits = calls.reduce((a, c) => a + ((c["est_credits"] as number) ?? 0), 0);
      await log("RSS_WRITER_USAGE", s.id, { writer: WRITER_MODEL, ai_calls: 0, fact_sheet: en.facts, structured_facts: en.facts.facts.length, source_words: text.split(/\s+/).length, body_words: g.body_paragraphs.filter(p => !p.startsWith("## ")).join(" ").split(/\s+/).length, calls, est_credits_story: Math.round(totalCredits * 10000) / 10000, anomalies: calls.filter((c) => c["anomaly"]).length, languages: ["en", ...versions.map((v) => v.lang)], pending }, enId);

      // Decision: sensitive types, generic titles or any removed/unsupported text always go to an editor.
      const reasons: string[] = [];
      if (REVIEW_TYPES.has(type)) reasons.push(`event_type_requires_editor: ${type}`);
      if (isGenericTitle(g.title)) reasons.push("generic_title");
      const secondary = !["tier_a", "tier_b"].includes(w.tier) && !(wire && companyId);
      const lowRisk = secondary && isLowRiskSecondary(type, `${s.headline} ${g.title} ${g.dek} ${g.body_paragraphs.join(" ")}`);
      if (secondary && !lowRisk) reasons.push(`secondary_source_only: ${w.label} — needs primary confirmation by an editor`);
      // Low-risk secondary: the "To verify" list is checked sentence by sentence against the full article in autoPublish.
      if (g.open_questions.length) reasons.push("rules_text_not_fully_supported_by_source");
      const all = [enId, ...versions.map((v) => v.id)];
      if (reasons.length) {
        for (const a of all) await log("EDITORIAL_REVIEW", s.id, { reasons, sources: [s.url] }, a);
        return { drafted: s.id, articleId: enId, decision: "EDITORIAL_REVIEW", reasons, versions: versions.map((v) => v.lang), pending };
      }
      const { autoPublish } = await import("./autopublish.server");
      const auto = await autoPublish(db, enId, { lowRiskSecondary: lowRisk }).catch((e) => ({ outcome: "needs_editorial_review", reasons: [(e as Error).message], state: "draft" }));
      const out: Record<string, unknown> = { en: auto };
      if (auto.outcome === "published") {
        for (const v of versions) {
          out[v.lang] = await autoPublish(db, v.id, { signalId: s.id, lowRiskSecondary: lowRisk, extraEvidence: `${g.title} ${g.dek} ${g.body_paragraphs.join(" ")} ${JSON.stringify(en.facts)}` }).catch((e) => ({ outcome: "needs_editorial_review", reasons: [(e as Error).message] }));
        }
      }
      await log(auto.outcome === "published" ? "AUTO_PUBLISH" : "EDITORIAL_REVIEW", s.id, { results: out, sources: [s.url] }, enId);
      return { drafted: s.id, articleId: enId, decision: auto.outcome === "published" ? "AUTO_PUBLISH" : "EDITORIAL_REVIEW", results: out, pending };
    } catch (e) {
      const msg = (e as Error).message.slice(0, 300);
      await log("AUTO_DRAFT_FAILED", s.id, { error: msg, writer: WRITER_MODEL, ai_calls: 0, calls, needs: "editor review" });
      if ((e as Error).name === "EditorialHold") {
        await log("RSS_RULES_HOLD", s.id, { reason: msg, writer: WRITER_MODEL, ai_calls: 0 });
        await log("EDITORIAL_REVIEW", s.id, { reasons: [msg], writer: WRITER_MODEL, ai_calls: 0 });
      }
      continue; // one failure never stops the next eligible story
    }
  }
  return { skipped: "no eligible story" };
}
