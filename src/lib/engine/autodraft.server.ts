// Automatic routine drafting (service role, called after the scheduled monitoring tick).
// Hard limits: 1 attempt per hour, 24 per 24 h, one attempt per story ever, no retries.
// Creates a DRAFT only; autoPublish then applies every existing safeguard unchanged.
import type { SupabaseClient } from "@supabase/supabase-js";
import { SYSTEM_PROMPT, buildPrompt, draftHtml, groundDraft, parseDraftJson } from "./grounding";
import { LIMITS, SENSITIVE_KINDS, evidencePackage, evidenceReadiness, type EvidenceRecord } from "./evidence";

type Db = SupabaseClient;
const AUTHOR_SLUG = "mlm-globe-editorial";
const HOURLY_MAX = 1;
const DAILY_MAX = 24;

class AiError extends Error { constructor(msg: string, public status: number) { super(msg); } }

/** A specific, identifiable story: not a page-change snapshot, and a URL that points below the site root. */
export function isRealStory(headline: string, url: string | null) {
  if (/^page changed:/i.test(headline.trim())) return false;
  if (!url) return false;
  try { const u = new URL(url); return u.pathname.replace(/\/+$/, "").length > 1; } catch { return false; }
}

async function streamDraft(prompt: string) {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) throw new AiError("AI is not configured for this project.", 401);
  const r = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Lovable-API-Key": key, Authorization: `Bearer ${key}`, "X-Lovable-AIG-SDK": "fetch" },
    body: JSON.stringify({ model: "openai/gpt-6-astra", stream: true, store: false, reasoning: { effort: "low" }, instructions: SYSTEM_PROMPT, input: prompt }),
  });
  if (!r.ok || !r.body) {
    const t = await r.text().catch(() => "");
    let m = t.slice(0, 300); try { const j = JSON.parse(t); m = j.error?.message ?? j.message ?? m; } catch { /* keep */ }
    throw new AiError(`AI request failed (${r.status}): ${m}`, r.status);
  }
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = ""; let out = "";
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf("\n\n")) >= 0) {
      const frame = buf.slice(0, i); buf = buf.slice(i + 2);
      for (const line of frame.split("\n")) if (line.startsWith("data:")) {
        const p = line.slice(5).trim(); if (!p || p === "[DONE]") continue;
        let ev: { type?: string; delta?: string; message?: string };
        try { ev = JSON.parse(p); } catch { continue; }
        if (ev.type === "response.output_text.delta") out += ev.delta ?? "";
        if (ev.type === "response.refusal.delta" || ev.type === "error") throw new AiError(ev.message ?? "The AI declined this request.", 200);
      }
    }
  }
  return parseDraftJson(out);
}

export async function autoDraftOnce(db: Db) {
  const since = (ms: number) => new Date(Date.now() - ms).toISOString();
  const count = async (ms: number) => (await db.from("editorial_events").select("id", { count: "exact", head: true }).eq("event_type", "AUTO_DRAFT_ATTEMPT").gte("occurred_at", since(ms))).count ?? 0;
  if ((await count(55 * 60_000)) >= HOURLY_MAX) return { skipped: "hourly limit reached" };
  if ((await count(24 * 3600_000)) >= DAILY_MAX) return { skipped: "daily limit reached" };
  // Credits/access pause: after a 401/402/403, wait 24 h before a single new attempt.
  const { data: lastFail } = await db.from("editorial_events").select("occurred_at").eq("event_type", "AUTO_DRAFT_PAUSED").gte("occurred_at", since(24 * 3600_000)).limit(1);
  if (lastFail?.length) return { skipped: "paused after AI credits/access error" };

  const { data: author } = await db.from("authors").select("id").eq("slug", AUTHOR_SLUG).eq("active", true).maybeSingle();
  if (!author) return { skipped: "MLM Globe Editorial author not active" };

  const { data: cands } = await db.from("watch_signals")
    .select("id,headline,url,summary,source_excerpt,relevance_score,requires_legal_review,observed_at,watchlist_items!inner(label,tier,kind,status,verification_status,verified_by,verified_at,source_type_on_conversion,source_language)")
    .eq("status", "new").eq("priority", "routine").eq("relevance_label", "relevant").eq("requires_legal_review", false)
    .is("article_id", null).is("draft_generated_at", null)
    // Newest real announcement first (priority only; dates are never changed), then relevance.
    .order("observed_at", { ascending: false, nullsFirst: false }).order("relevance_score", { ascending: false }).limit(50);
  const { data: tried } = await db.from("editorial_events").select("signal_id").eq("event_type", "AUTO_DRAFT_ATTEMPT").not("signal_id", "is", null);
  const triedIds = new Set((tried ?? []).map((t) => t.signal_id as string));

  type W = { label: string; tier: string; kind: string; status: string; verification_status: string; source_type_on_conversion: string | null; source_language: string | null; verified_by: string | null; verified_at: string | null };
  for (const s of (cands ?? []) as unknown as { id: string; headline: string; url: string | null; summary: string | null; source_excerpt: string | null; relevance_score: number | null; observed_at: string | null; watchlist_items: W }[]) {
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
    const source = evidencePackage(records).text;
    if (source.length < 80) continue;

    // Selected. Record the attempt BEFORE the AI call: counts toward limits and prevents any second attempt.
    await db.from("editorial_events").insert({ event_type: "AUTO_DRAFT_ATTEMPT", signal_id: s.id, details: { headline: s.headline, source: w.label, relevance: s.relevance_score, ai_calls: 1, retries: 0 } } as never);
    try {
      const g = groundDraft(await streamDraft(buildPrompt({ language: "en", publication: w.label, url: s.url ?? "", headline: s.headline, text: source, maxChars: LIMITS.PACKAGE_CHARS })), `${s.headline} ${source} ${w.label}`);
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
      const status = e instanceof AiError ? e.status : 0;
      const msg = (e as Error).message.slice(0, 300);
      await db.from("editorial_events").insert({ event_type: "AUTO_DRAFT_FAILED", signal_id: s.id, details: { error: msg, status } } as never);
      if ([401, 402, 403].includes(status)) await db.from("editorial_events").insert({ event_type: "AUTO_DRAFT_PAUSED", details: { status, error: msg } } as never);
      return { failed: s.id, error: msg };
    }
  }
  return { skipped: "no eligible routine story" };
}
