import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { draftHtml, groundDraft } from "./grounding";
import { LIMITS, SENSITIVE_KINDS, evidencePackage, evidenceReadiness, type EvidenceRecord } from "./evidence";

async function roleOf(sb: { from: (t: "profiles") => any }, uid: string) {
  const { data } = await sb.from("profiles").select("role,active").eq("id", uid).maybeSingle();
  return data?.active ? (data.role as string | null) : null;
}

/** Editor/admin "Run now" for one source (or the next due batch). */
export const runMonitorNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ itemId: z.string().uuid().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const role = await roleOf(context.supabase as never, context.userId);
    if (role !== "admin" && role !== "editor") throw new Error("Only editors and admins can start monitoring runs.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { tick } = await import("./monitor.server");
    return JSON.parse(JSON.stringify(await tick(supabaseAdmin, data.itemId)));
  });

/** Run the scheduled discovery and publishing pipeline with the same lease and editorial checks. */
export const runNewsroomNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const role = await roleOf(context.supabase as never, context.userId);
    if (role !== "admin" && role !== "editor") throw new Error("Only editors and admins can run the newsroom.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runNewsCycle } = await import("./news-cycle.server");
    return runNewsCycle(supabaseAdmin as never);
  });

/** Clears the 3-failure pause after a human has checked the source. */
export const resetSourceFailures = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ itemId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const role = await roleOf(context.supabase as never, context.userId);
    if (role !== "admin" && role !== "editor") throw new Error("Only editors and admins can reset a source.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("watchlist_items").update({ consecutive_failures: 0 } as never).eq("id", data.itemId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Rules operate on the full source only; related documents must never be flattened into an event. */
async function rulesDraft(records: EvidenceRecord[], p: { language: "en" | "es" | "pt"; publication: string; url: string; headline: string }) {
  const full = records.find((r) => r.evidence_kind === "full_source" && r.extraction_status === "ok" && r.body_text);
  if (!full?.body_text) throw new Error("A full saved source is required for RSS rules; discovery snippets are not enough.");
  const { writeEnglish, writeLocalized } = await import("./writer.server");
  const en = await writeEnglish({ ...p, text: full.body_text, published: full.published_at ?? null });
  return p.language === "en" ? en.draft : (await writeLocalized(p.language, en.facts, en.draft, full.body_text)).draft;
}

/** Editor/admin: retrieve full primary-source evidence + a few directly linked official documents. Never calls AI, never edits a draft. */
export const retrieveSourceEvidence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ signalId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const role = await roleOf(context.supabase as never, context.userId);
    if (role !== "admin" && role !== "editor") throw new Error("Only editors and admins can retrieve source evidence.");
    const { data: vis } = await context.supabase.from("watch_signals").select("id,article_id").eq("id", data.signalId).maybeSingle();
    if (!vis) throw new Error("Detection not found or not visible to you.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { retrieveEvidence } = await import("./evidence.server");
    // Dedicated audit event for every retrieval attempt (success, skip or failure).
    const log = (details: Record<string, unknown>) => supabaseAdmin.from("editorial_events" as never).insert({
      event_type: "EVIDENCE_RETRIEVAL", actor_id: context.userId, signal_id: vis.id, article_id: (vis as { article_id: string | null }).article_id, details,
    } as never);
    try {
      const r = await retrieveEvidence(supabaseAdmin as never, data.signalId);
      await log({ outcome: r.skipped ? "skipped" : "completed", skipped_reason: r.skipped, new_evidence_stored: r.created > 0, created: r.created, duplicates: r.duplicates, results: r.results });
      return JSON.parse(JSON.stringify(r));
    } catch (e) {
      await log({ outcome: "failed", new_evidence_stored: false, failure_reason: (e as Error).message.slice(0, 300) });
      throw e;
    }
  });

/** Manual "Generate draft". Creates a DRAFT only (atomic with source attachment); publication stays behind the human workflow. */
export const generateDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ signalId: z.string().uuid(), authorId: z.string().uuid(), language: z.enum(["en", "es", "pt"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const role = await roleOf(sb as never, context.userId);
    if (!role || !["admin", "editor", "reviewer"].includes(role)) throw new Error("Only editors, reviewers and admins can generate drafts.");
    const { data: s, error } = await sb.from("watch_signals").select("id,headline,url,summary,source_excerpt,status,article_id,requires_legal_review,watchlist_items(label,tier,kind)").eq("id", data.signalId).maybeSingle();
    if (error || !s) throw new Error(error?.message ?? "Signal not found or not visible to you.");
    if (s.article_id || s.status === "converted") throw new Error("This signal already has an article.");
    if (!["new", "triaged"].includes(s.status)) throw new Error("Only open signals can be drafted.");
    const w = s.watchlist_items as unknown as { label: string; tier: string; kind: string } | null;
    if (w?.tier === "tier_e") throw new Error("Tier E sources are leads only and cannot back a draft.");
    // Evidence-readiness gate (deterministic, before drafting). Sensitive stories need full official evidence.
    const { data: evRows } = await sb.from("source_evidence" as never).select("evidence_kind,authority,url,canonical_url,title,extraction_status,body_text,content_format,published_at").eq("signal_id", s.id);
    const excerpt = (s.source_excerpt ?? s.summary ?? "").trim();
    const records = [...((evRows ?? []) as EvidenceRecord[])];
    if (!records.some((r) => r.evidence_kind === "discovery_excerpt") && excerpt) records.push({ evidence_kind: "discovery_excerpt", authority: "discovery_only", url: s.url ?? "", canonical_url: s.url ?? "", title: s.headline, extraction_status: "ok", body_text: excerpt, content_format: "feed" });
    const ready = evidenceReadiness(records, SENSITIVE_KINDS.has(w?.kind ?? "") || !!s.requires_legal_review);
    if (!ready.generateAllowed) throw new Error(ready.warnings.join(" ") || "Evidence is not sufficient for a grounded draft.");
    const source = evidencePackage(records).text;
    if (source.length < 80) throw new Error("Not enough saved source text to write a grounded draft.");
    const g = groundDraft(await rulesDraft(records, { language: data.language, publication: w?.label ?? "", url: s.url ?? "", headline: s.headline }), `${s.headline} ${source} ${w?.label ?? ""}`);
    const slug = `${g.title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90)}-${Math.random().toString(36).slice(2, 7)}`;
    const { data: id, error: e } = await sb.rpc("engine_create_draft" as never, {
      p_signal: s.id, p_author: data.authorId, p_language: data.language, p_title: g.title.slice(0, 200), p_dek: g.dek.slice(0, 400) || null,
      p_body: draftHtml(g, data.language), p_slug: slug, p_seo_title: g.seo_title, p_seo_description: g.seo_description,
    } as never);
    if (e || !id) throw new Error((e as { message?: string } | null)?.message ?? "Could not create the draft.");
    // Automatic editorial pass: publishes only when every safeguard passes; otherwise stays for editorial review.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { autoPublish } = await import("./autopublish.server");
    const auto = await autoPublish(supabaseAdmin as never, id as unknown as string).catch((e) => ({ outcome: "needs_editorial_review", reasons: [(e as Error).message], state: "draft" }));
    return { articleId: id as unknown as string, removedParagraphs: g.removed, toVerify: g.open_questions.length, auto };
  });

/** Editor/admin: regenerate an EXISTING draft once from its stored evidence package.
 *  Zero AI calls, no retry. The previous version is saved to article_revisions first. Stays a draft; slug preserved. */
export const regenerateDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ articleId: z.string().uuid(), confirm: z.literal(true) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const role = await roleOf(sb as never, context.userId);
    if (role !== "admin" && role !== "editor") throw new Error("Only editors and admins can regenerate drafts.");
    const { data: a, error } = await sb.from("articles").select("id,state,article_language,title,dek,body_html,seo_title,seo_description,slug").eq("id", data.articleId).maybeSingle();
    if (error || !a) throw new Error(error?.message ?? "Article not found or not visible to you.");
    if (a.state !== "draft") throw new Error("Only articles in the draft state can be regenerated.");
    const { data: s } = await sb.from("watch_signals").select("id,headline,url,summary,source_excerpt,requires_legal_review,watchlist_items(label,tier,kind)").eq("article_id", a.id).maybeSingle();
    if (!s) throw new Error("This draft has no linked detection, so it has no evidence package.");
    const w = s.watchlist_items as unknown as { label: string; tier: string; kind: string } | null;
    const { data: evRows } = await sb.from("source_evidence" as never).select("evidence_kind,authority,url,canonical_url,title,extraction_status,body_text,content_format,published_at").eq("signal_id", s.id);
    const records = [...((evRows ?? []) as EvidenceRecord[])];
    const ready = evidenceReadiness(records, SENSITIVE_KINDS.has(w?.kind ?? "") || !!s.requires_legal_review);
    if (!ready.generateAllowed) throw new Error(ready.warnings.join(" ") || "Evidence is not sufficient for a grounded draft.");
    const pkg = evidencePackage(records, ready.level === "deep" ? LIMITS.DEEP_PACKAGE_CHARS : LIMITS.PACKAGE_CHARS);
    const { data: rev, error: re } = await sb.from("article_revisions" as never).insert({ article_id: a.id, title: a.title, dek: a.dek, body_html: a.body_html ?? "", seo_title: a.seo_title, seo_description: a.seo_description, slug: a.slug, reason: "Before regeneration from stored evidence package", created_by: context.userId } as never).select("id").single();
    if (re || !rev) throw new Error(`Could not save the previous version, so nothing was regenerated: ${re?.message ?? "no revision id"}`);
    const lang = a.article_language as "en" | "es" | "pt";
    const g = groundDraft(await rulesDraft(records, { language: lang, publication: w?.label ?? "", url: s.url ?? "", headline: s.headline }), `${s.headline} ${pkg.text} ${w?.label ?? ""} MLM Globe`);
    const { error: ue } = await sb.from("articles").update({ title: g.title.slice(0, 200), dek: g.dek.slice(0, 400) || null, body_html: draftHtml(g, lang), seo_title: g.seo_title.slice(0, 70) || null, seo_description: g.seo_description.slice(0, 170) || null } as never).eq("id", a.id);
    if (ue) throw new Error(`Rules draft was produced but could not be saved: ${ue.message}`);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("watch_signals").update({ draft_generated_at: new Date().toISOString() } as never).eq("id", s.id);
    // Dedicated regeneration event (not a generic edit), written through the user's client so the actor is the editor.
    await sb.rpc("record_article_regeneration" as never, { p_article: a.id, p_previous_revision: (rev as { id: string }).id,
      p_details: { signal_id: s.id, evidence_used: pkg.used, package_chars: pkg.text.length, ai_calls: 0, writer: "rss-rules-v1", retries: 0 } } as never);
    return { aiCalls: 0, retries: 0, packageChars: pkg.text.length, evidenceUsed: pkg.used, removedParagraphs: g.removed, toVerify: g.open_questions.length };
  });

/** Editor/admin: run the existing automatic checks on one unpublished draft. Never publishes. */
export const runAutoChecks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ articleId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const role = await roleOf(context.supabase as never, context.userId);
    if (role !== "admin" && role !== "editor") throw new Error("Only editors and admins can run automatic checks.");
    const { data: a } = await context.supabase.from("articles").select("id,state").eq("id", data.articleId).maybeSingle();
    if (!a) throw new Error("Article not found or not visible to you.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { autoPublish } = await import("./autopublish.server");
    const r = await autoPublish(supabaseAdmin as never, data.articleId, { publish: false });
    const { data: blockers } = await supabaseAdmin.rpc("article_publication_blockers", { p_article_id: data.articleId });
    return { ...r, blockers: (blockers as string[] | null) ?? [] };
  });

/** Read-only continuity status for newsroom operators. Never starts a cycle or publishes. */
export const newsroomStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const role = await roleOf(context.supabase as never, context.userId);
    if (role !== "admin" && role !== "editor") throw new Error("Editors and admins only.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [cycle, attempt, news] = await Promise.all([
      supabaseAdmin.from("editorial_events").select("occurred_at").eq("event_type", "NEWS_CYCLE_COMPLETED").order("occurred_at", { ascending: false }).limit(1).maybeSingle(),
      supabaseAdmin.from("editorial_events").select("occurred_at,event_type,details").in("event_type", ["NEWS_CYCLE_COMPLETED", "NEWS_CYCLE_FAILED"]).order("occurred_at", { ascending: false }).limit(1).maybeSingle(),
      supabaseAdmin.from("articles").select("published_at").eq("state", "published").eq("article_language", "en").eq("format", "news").order("published_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle(),
    ]);
    if (cycle.error || attempt.error || news.error) throw new Error("Could not read newsroom continuity status");
    const { continuityWarnings } = await import("./continuity");
    const lastCycle = cycle.data?.occurred_at ?? null;
    const lastPublication = news.data?.published_at ?? null;
    return { lastCycle, lastPublication, lastAttempt: attempt.data, warnings: continuityWarnings(lastCycle, lastPublication) };
  });
