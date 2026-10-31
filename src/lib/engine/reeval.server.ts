// One-time re-evaluation of the seven Direct Selling News drafts under the low-risk secondary policy.
// Reuses the saved drafts (no AI; existing translations only) and every autoPublish safeguard.
import type { SupabaseClient } from "@supabase/supabase-js";
import { eventType, isLowRiskSecondary } from "./brief";
import { DATE_REOPEN } from "./autodraft.server";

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
    // Legacy drafts have no structured fact sheet. Do not relabel English as ES/PT or call AI.
    // New RSS stories get all three versions from one fact sheet in autodraft.server.ts.
    const pendingLanguages = ["es", "pt"].filter((lang) => !versions.some((v) => v.lang === lang));
    const type = eventType(s.headline);
    const lowRisk = isLowRiskSecondary(type, `${s.headline} ${enText}`);
    const out: Record<string, unknown> = { signal: sid, headline: s.headline, type, low_risk: lowRisk, pending_languages: pendingLanguages, ai_calls: 0 };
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
