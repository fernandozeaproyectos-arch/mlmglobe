// One-time re-evaluation of the seven Direct Selling News drafts under the low-risk secondary policy.
// Reuses the saved drafts (no new AI except one single attempt for a missing language) and every autoPublish safeguard.
import type { SupabaseClient } from "@supabase/supabase-js";
import { eventType, isLowRiskSecondary } from "./brief";
import { DATE_REOPEN } from "./autodraft.server";
import type { Draft } from "./grounding";

const strip = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

// Final one-time pass: Mary Kay (ES/PT), The Real Brokerage and the factual USANA version. Marker must match ^[A-Z_]+$.
export const REEVAL_FINAL = ["1eb050e3-db92-453c-800a-513e640f8abe", "27e4a232-d538-4648-9afc-0c29dfcf842c", "77167347-218d-48ce-8279-d1970d4f309a"];

/** One-time low-risk DSN re-evaluation (Atomy award, ASEA award). */
export const REEVAL_DSN_LOWRISK = ["315c47cc-0eeb-47cc-a746-c7cd54d0dbd5", "94f8dd84-09bb-4853-902d-64c7bb6ce27d"];

export const REEVAL_USANA = ["77167347-218d-48ce-8279-d1970d4f309a"]; // USANA signal (the earlier id was Mary Kay's)

export async function reevaluateSecondaryDrafts(db: SupabaseClient, signals: Iterable<string> = DATE_REOPEN, marker = "SECONDARY_POLICY_REEVAL") {
  const { count } = await db.from("editorial_events").select("id", { count: "exact", head: true }).eq("event_type", marker);
  if (count) return { skipped: "already re-evaluated" };
  const { autoPublish } = await import("./autopublish.server");
  const results: Record<string, unknown>[] = [];
  for (const sid of signals) {
    const { data: sig } = await db.from("watch_signals").select("id,headline,article_id").eq("id", sid).maybeSingle();
    const s = sig as { id: string; headline: string; article_id: string | null } | null;
    if (!s?.article_id) { results.push({ signal: sid, outcome: "no_draft" }); continue; }
    const { data: en } = await db.from("articles").select("id,title,dek,body_html,state,author_id,featured_image_id,primary_source_id").eq("id", s.article_id).maybeSingle();
    const a = en as { id: string; title: string; dek: string | null; body_html: string | null; state: string; author_id: string; featured_image_id: string | null; primary_source_id: string | null } | null;
    if (!a) continue;
    const { data: tr } = await db.from("translations").select("target_article_id,articles:target_article_id(article_language,state)").eq("source_article_id", a.id);
    const versions = ((tr ?? []) as unknown as { target_article_id: string; articles: { article_language: string; state: string } }[]).map((t) => ({ id: t.target_article_id, lang: t.articles.article_language }));
    const enText = `${a.title} ${a.dek ?? ""} ${strip(a.body_html ?? "")}`;
    // Missing language: exactly one attempt from the saved English draft; failure leaves only that language pending.
    let aiNote: unknown = null;
    for (const lang of ["es", "pt"] as const) {
      if (versions.some((v) => v.lang === lang)) continue;
      try {
        const { writeLocalized, WRITER_MODEL } = await import("./writer.server");
        const { data: evd } = await db.from("source_evidence").select("body_text").eq("signal_id", sid).eq("evidence_kind", "full_source").maybeSingle();
        const paras = strip(a.body_html ?? "").split(/(?<=\.)\s+/).slice(0, 12);
        const loc = await writeLocalized(lang, { english_article: enText } as never, { title: a.title, dek: a.dek ?? "", body_paragraphs: paras } as unknown as Draft, (evd as { body_text?: string } | null)?.body_text ?? enText);
        const { draftHtml, groundDraft } = await import("./grounding");
        const lg = groundDraft(loc.draft, `${enText} ${(evd as { body_text?: string } | null)?.body_text ?? ""}`);
        const slug = `${lg.title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90)}-${Math.random().toString(36).slice(2, 7)}`;
        const { data: art, error } = await db.from("articles").insert({ article_language: lang, title: lg.title.slice(0, 200), dek: lg.dek.slice(0, 400) || null, body_html: draftHtml(lg, lang), slug, format: "news", nature: "editorial", state: "draft", author_id: a.author_id, featured_image_id: a.featured_image_id, seo_title: lg.seo_title.slice(0, 70) || null, seo_description: lg.seo_description.slice(0, 170) || null } as never).select("id").single();
        if (error || !art) throw new Error(error?.message ?? "insert failed");
        const aid = (art as { id: string }).id;
        await db.from("translations").insert({ source_article_id: a.id, target_article_id: aid } as never);
        const { data: subs } = await db.from("article_companies").select("company_id,response_required").eq("article_id", a.id);
        if (subs?.length) await db.from("article_companies").insert((subs as { company_id: string; response_required: boolean }[]).map((x) => ({ ...x, article_id: aid })) as never);
        if (a.primary_source_id) await db.rpc("set_article_primary_source" as never, { p_article_id: aid, p_source_id: a.primary_source_id } as never);
        versions.push({ id: aid, lang });
        aiNote = { lang, model: WRITER_MODEL, ...loc.usage, retries: loc.retries };
        await db.from("editorial_events").insert({ event_type: "AI_USAGE", signal_id: sid, article_id: aid, details: { calls: [aiNote], est_credits_story: (loc.usage as { est_credits?: number }).est_credits ?? null, reason: "missing language, single attempt" } } as never);
      } catch (e) { aiNote = { lang, error: (e as Error).message.slice(0, 200) }; }
    }
    const type = eventType(s.headline);
    const lowRisk = isLowRiskSecondary(type, `${s.headline} ${enText}`);
    const out: Record<string, unknown> = { signal: sid, headline: s.headline, type, low_risk: lowRisk, ai: aiNote };
    if (!lowRisk) { out["outcome"] = "EDITORIAL_REVIEW"; out["reason"] = ["results", "results_date", "guidance"].includes(type) ? "financial results need official company confirmation" : "sensitive topic or category not authorized for secondary auto-publication"; results.push(out); continue; }
    const r = await autoPublish(db, a.id, { lowRiskSecondary: true, signalId: sid }).catch((e) => ({ outcome: "needs_editorial_review", reasons: [(e as Error).message] }));
    out["en"] = r;
    const enLive = r.outcome === "published" || a.state === "published";
    if (enLive) for (const v of versions) out[v.lang] = await autoPublish(db, v.id, { lowRiskSecondary: true, signalId: sid, extraEvidence: enText }).catch((e) => ({ outcome: "needs_editorial_review", reasons: [(e as Error).message] }));
    out["outcome"] = enLive ? "AUTO_PUBLISH" : "EDITORIAL_REVIEW";
    await db.from("editorial_events").insert({ event_type: out["outcome"] as string, signal_id: sid, article_id: a.id, details: { policy: "low_risk_secondary_v1", results: out } } as never);
    results.push(out);
  }
  await db.from("editorial_events").insert({ event_type: marker, details: { results } } as never);
  return { results };
}

/** Signals from the last 7 days whose drafts are still held (never published, never rejected), newest first, max 12. */
export async function recentHeldSignals(db: SupabaseClient, limit = 12) {
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const { data } = await db.from("watch_signals").select("id,article_id,articles:article_id(state)").gte("observed_at", since).not("article_id", "is", null).order("observed_at", { ascending: false }).limit(60);
  return ((data ?? []) as unknown as { id: string; articles: { state: string } | null }[])
    .filter((r) => ["draft", "in_review", "pending_verification"].includes(r.articles?.state ?? "")).slice(0, limit).map((r) => r.id);
}

/** Language retry: a published story's ES/PT version that is still a draft gets exactly one more automatic check
 *  (no AI, no rewrite of the correct languages); a second failure sends only that language to Review. */
export async function retryPendingLanguages(db: SupabaseClient) {
  const since = new Date(Date.now() - 3 * 864e5).toISOString();
  const { data: evs } = await db.from("editorial_events").select("article_id,signal_id").eq("event_type", "AUTO_PUBLISH").gte("occurred_at", since).not("article_id", "is", null);
  const { autoPublish } = await import("./autopublish.server");
  const out: Record<string, unknown>[] = [];
  for (const e of (evs ?? []) as { article_id: string; signal_id: string | null }[]) {
    const { data: en } = await db.from("articles").select("state,title,dek,body_html").eq("id", e.article_id).maybeSingle();
    const a = en as { state: string; title: string; dek: string | null; body_html: string | null } | null;
    if (a?.state !== "published") continue;
    const { data: tr } = await db.from("translations").select("target_article_id,articles:target_article_id(article_language,state)").eq("source_article_id", e.article_id);
    for (const t of (tr ?? []) as unknown as { target_article_id: string; articles: { article_language: string; state: string } }[]) {
      if (t.articles.state !== "draft") continue;
      const { count } = await db.from("editorial_events").select("id", { count: "exact", head: true }).in("event_type", ["LANG_RETRY", "LANG_RETRY_FAILED"]).eq("article_id", t.target_article_id);
      if (count) continue; // already retried once: stays in Review
      const r = await autoPublish(db, t.target_article_id, { ...(e.signal_id ? { signalId: e.signal_id } : {}), lowRiskSecondary: true, extraEvidence: `${a.title} ${a.dek ?? ""} ${strip(a.body_html ?? "")}` }).catch((x) => ({ outcome: "needs_editorial_review", reasons: [(x as Error).message] }));
      const ok = r.outcome === "published";
      await db.from("editorial_events").insert({ event_type: ok ? "LANG_RETRY" : "LANG_RETRY_FAILED", signal_id: e.signal_id, article_id: t.target_article_id, details: { lang: t.articles.article_language, result: r, ai_calls: 0, ...(ok ? {} : { needs: "editor review (this language only)" }) } } as never);
      out.push({ article: t.target_article_id, lang: t.articles.article_language, outcome: r.outcome });
    }
  }
  return { language_retries: out };
}
