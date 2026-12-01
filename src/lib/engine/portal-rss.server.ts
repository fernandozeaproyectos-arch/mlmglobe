import type { SupabaseClient } from "@supabase/supabase-js";
import { portalBody, portalLanguage, portalEditoriallyRelevant, portalSafetyHold, PORTAL_POLICY } from "./portal-rss";
import { eventType, freshness, freshnessDays } from "./brief";
import { companyCatalog, catalogNames } from "./company-catalog.server";

type Source = { label: string; status: string; verification_status: string; source_language: string | null; feed_url: string | null; verified_by: string | null; verified_at: string | null };
type Signal = { article_id?: string | null; id: string; headline: string; url: string; source_excerpt: string | null; watchlist_items: Source };
/** Uploaded portal flow: approved feed -> sector filter -> exact dedupe -> attributed text -> publication. */
export async function publishPortalQueue(db: SupabaseClient, deadline: number) {
  const companyNames = catalogNames(await companyCatalog(db));
  const log = async (event_type: string, signal_id: string, details: Record<string, unknown>, article_id?: string) => {
    const result = await db.from("editorial_events").insert({ event_type, signal_id, article_id: article_id ?? null, details: { policy: PORTAL_POLICY, ai_calls: 0, ...details } });
    if (result.error) throw new Error(result.error.message);
  };
  const results: Record<string, unknown>[] = [];
  let publicationSlots = 10;
  const processSignal = async (signal: Signal) => {
    const source = signal.watchlist_items;
    if (!signal.url || !source.feed_url || source.status !== "active" || source.verification_status !== "verified") return;
    try {
    const history = await db.from("editorial_events").select("event_type,occurred_at,details").eq("signal_id", signal.id).in("event_type", ["PORTAL_RSS_HOLD", "PORTAL_RSS_DUPLICATE", "PORTAL_RSS_FAILED"]).order("occurred_at", { ascending: false }).limit(1);
    if (history.error) throw new Error(history.error.message);
    const prior = history.data?.[0];
    const priorDetails = prior?.details as { reasons?: string[] } | null | undefined;
    const photoPending = prior?.event_type === "PORTAL_RSS_HOLD" && priorDetails?.reasons?.length === 1 && priorDetails.reasons[0] === "missing_cover";
    const catalogRecheck = prior?.event_type === "PORTAL_RSS_HOLD" && priorDetails?.reasons?.length === 1 && priorDetails.reasons[0] === "outside_sector";
    if (prior && ((!photoPending && !catalogRecheck && prior.event_type !== "PORTAL_RSS_FAILED") || Date.now() - Date.parse(prior.occurred_at) < 60_000)) return;
      const evidence = await db.from("source_evidence").select("body_text,title,published_at,headings").eq("signal_id", signal.id).eq("content_format", "feed").contains("headings", JSON.stringify([{ policy: PORTAL_POLICY }])).eq("extraction_status", "ok").maybeSingle();
      if (evidence.error) throw new Error(evidence.error.message);
      // Never substitute saved page scraps for a feed entry. The next real scan supplies the payload.
      if (!evidence.data?.body_text) return;
      const body: string = evidence.data.body_text;
      const title = evidence.data.title ?? signal.headline;
      if (catalogRecheck && !portalEditoriallyRelevant(title, body, companyNames)) return;
      const current = freshness(evidence.data.published_at, Date.now(), freshnessDays(eventType(title)));
      if (current !== "fresh") {
        await log("PORTAL_RSS_HOLD", signal.id, { reasons: [current === "stale" ? "stale_feed_entry" : "unverified_feed_date"] });
        return;
      }
      const metadata = (evidence.data.headings as { language?: string | null; image_url?: string | null }[] | null)?.[0];
      const language = portalLanguage(`${title} ${body}`, metadata?.language ?? source.source_language);
      const reasons = [!portalEditoriallyRelevant(title, body, companyNames) ? "outside_sector" : "", !language ? "unknown_actual_language" : "", portalSafetyHold(`${title} ${body}`) ? "sensitive_claim_requires_review" : "", !body.trim() ? "empty_feed_body" : "", title.length > 200 ? "headline_exceeds_limit" : ""].filter(Boolean);
      if (reasons.length || !language) {
        await log("PORTAL_RSS_HOLD", signal.id, { reasons });
        results.push({ signal: signal.id, decision: "review", reasons }); return;
      }
      const paragraphs = body.split(/\n+/).filter((paragraph) => paragraph.trim());
      const html = portalBody(paragraphs, source.label, signal.url, language);
      // A transient failure after creation must resume the same draft, not abandon it or create a duplicate.
      const created = signal.article_id ? { data: signal.article_id, error: null } : await db.rpc("portal_rss_create_draft", { p_signal: signal.id, p_language: language, p_title: title, p_body: html, p_source_body: body, p_source_date: evidence.data.published_at ?? null });
      if (created.error) throw new Error(created.error.message);
      const articleId = typeof created.data === "string" ? created.data : null;
      if (!articleId) { await log("PORTAL_RSS_DUPLICATE", signal.id, {}); results.push({ signal: signal.id, decision: "duplicate" }); return; }
      // Every entry gets a bounded lookup in its feed and original article; other news continues.
      let cover: string | null = null; let photoError: string | null = null;
      try {
          const { sourceArticlePhoto } = await import("./source-photo.server");
          cover = await sourceArticlePhoto(db, signal.id, signal.article_id ?? undefined, metadata?.image_url);
        } catch (error) { photoError = (error as Error).message.slice(0, 180); }
      // Owner instruction: failed real-cover searches are terminal rejection, never a review queue.
      if (!cover) {
        const rejected = await db.rpc("portal_rss_reject_no_cover" as never, { p_signal: signal.id, p_reason: photoError } as never);
        if (rejected.error) throw new Error(rejected.error.message);
        results.push({ signal: signal.id, article: articleId, decision: rejected.data === true ? "rejected" : "skipped", reasons: ["missing_real_cover"] }); return;
      }
      {
          const assigned = await db.from("articles").update({ featured_image_id: cover }).eq("id", articleId);
          if (assigned.error) throw new Error(assigned.error.message);
      }
      if (!publicationSlots) return;
      publicationSlots--;
      let publishedOk = false;
      try {
        const published = await db.rpc("portal_rss_publish", { p_article: articleId });
        if (published.error) throw new Error(published.error.message);
        publishedOk = published.data === true;
      } finally { if (!publishedOk) publicationSlots++; }
      await log(publishedOk ? "PORTAL_RSS_PUBLISHED" : "PORTAL_RSS_HOLD", signal.id, { language, cover, photo_error: photoError, source: signal.url, source_date: evidence.data.published_at, feed_words: body.split(/\s+/).length }, articleId);
      results.push({ signal: signal.id, article: articleId, language, cover, decision: publishedOk ? "published" : "review" });
      // Existing zero-AI localization is used only when it can render genuinely translated facts.
      if (publishedOk && language === "en" && Date.now() + 5000 < deadline) {
        try {
          const { extractNewsFacts, renderNews } = await import("./rss-writer");
          const { draftHtml } = await import("./grounding");
          const company = await db.from("watch_signals").select("company_id,companies(legal_name,trade_name)").eq("id", signal.id).maybeSingle();
          const entity = company.data?.companies as unknown as { legal_name?: string; trade_name?: string } | null;
          const facts = extractNewsFacts({ publication: source.label, url: signal.url, headline: title, published: evidence.data.published_at, text: body, subjects: [entity?.legal_name, entity?.trade_name].filter((name): name is string => !!name) });
          for (const lang of ["es", "pt"] as const) {
            const draft = renderNews(facts, lang);
            const localized = await db.rpc("portal_rss_localize", { p_article: articleId, p_language: lang, p_title: draft.title, p_body: draftHtml(draft, lang) });
            if (localized.error) throw new Error(localized.error.message);
          }
          await log("PORTAL_RSS_LOCALIZED", signal.id, { languages: ["es", "pt"] }, articleId);
        } catch (error) { await log("PORTAL_RSS_TRANSLATION_PENDING", signal.id, { reason: (error as Error).message.slice(0, 200), original_language_published: true }, articleId); }
      }
    } catch (error) {
      await log("PORTAL_RSS_FAILED", signal.id, { error: (error as Error).message.slice(0, 300) });
      results.push({ signal: signal.id, decision: "failed" });
    }
  };
  const queue = portalQueue(db, deadline);
  const worker = async () => {
    while (publicationSlots > 0 && results.length < 60 && Date.now() + 35_000 < deadline) {
      const next = await queue.next();
      if (next.done) return;
      await processSignal(next.value);
    }
  };
  // Three independent stories share the existing cycle lease. One slow photograph
  // cannot monopolize publication, and synchronous slot claims cap successes at ten.
  await Promise.all([worker(), worker(), worker()]);
  return { policy: PORTAL_POLICY, target: 10, minimum_target: 5, target_met: results.filter((result) => result["decision"] === "published").length >= 5, processed: results.length, published: results.filter((result) => result["decision"] === "published").length, results, ai_calls: 0 };
}

/** Recover linked portal drafts first, then traverse the entire new-signal queue.
 * Pagination is ordered by an immutable unique ID and bounded by the cycle deadline.
 * Published articles and editorial holds never re-enter automated publication.
 */
export async function* portalQueue(db: SupabaseClient, deadline: number): AsyncGenerator<Signal> {
  for (const resume of [true, false]) {
    let cursor: string | null = null;
    while (Date.now() + 35_000 < deadline) {
      const fields = "id,article_id,headline,url,source_excerpt,watchlist_items!inner(label,status,verification_status,source_language,feed_url,verified_by,verified_at)";
      let query = db.from("watch_signals").select(resume ? `${fields},articles!inner(state,rss_policy)` : fields)
        .eq("status", "new").eq("requires_legal_review", false).eq("relevance_label", "relevant");
      query = resume ? query.not("article_id", "is", null).eq("articles.rss_policy", PORTAL_POLICY).in("articles.state", ["draft", "in_review"])
        : query.is("article_id", null);
      if (cursor) query = query.gt("id", cursor);
      const page = await query.order("id").limit(100);
      if (page.error) throw new Error(page.error.message);
      const rows = (page.data ?? []) as unknown as Signal[];
      for (const row of rows) {
        if (Date.now() + 35_000 >= deadline) return;
        yield row;
      }
      if (rows.length < 100) break;
      cursor = rows[rows.length - 1]!.id;
    }
  }
}
