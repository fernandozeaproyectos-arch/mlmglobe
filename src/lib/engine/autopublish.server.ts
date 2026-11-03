// Automatic editorial pass (service role). Never writes article text, never invents a response, never bypasses a blocker:
// the database publication guard re-checks every rule when the state changes to published.
import type { SupabaseClient } from "@supabase/supabase-js";
import { autoVerificationProblems, explainCompanyStatement, fastTrackEligible, findCompanyStatement, mentionsMatter, stripHtml, withoutVerifySection } from "./autopublish";
import { verifyItems } from "./evidence";

type Db = SupabaseClient;
export type AutoResult = { outcome: "published" | "needs_editorial_review" | "skipped"; reasons: string[]; state: string };

async function fetchText(url: string) {
  try {
    const r = await fetch(url, { headers: { "User-Agent": "MLMGlobeBot/1.0 (+https://mlmglobe.com)" }, redirect: "follow", signal: AbortSignal.timeout(12000) });
    if (!r.ok) return null;
    return stripHtml((await r.text()).replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")).slice(0, 200000);
  } catch { return null; }
}

export async function autoPublish(db: Db, articleId: string, opts: { publish?: boolean; signalId?: string; extraEvidence?: string; lowRiskSecondary?: boolean } = {}): Promise<AutoResult> {
  const log = (event_type: string, details: Record<string, unknown>) =>
    db.from("editorial_events").insert({ event_type, article_id: articleId, details } as never);
  const { data: a } = await db.from("articles").select("id,state,title,dek,body_html,editorial_risk,primary_source_id").eq("id", articleId).maybeSingle();
  if (!a) return { outcome: "skipped", reasons: ["article_not_found"], state: "" };
  let state = a.state as string;
  if (!["draft", "pending_verification", "in_review"].includes(state)) return { outcome: "skipped", reasons: [`state_${state}`], state };
  const enhanced = a.editorial_risk === "enhanced";

  const { data: p } = a.primary_source_id
    ? await db.from("sources").select("tier,verification_status,publication_name,source_type").eq("id", a.primary_source_id).maybeSingle()
    : { data: null };
  const { data: sig } = opts.signalId
    ? await db.from("watch_signals").select("id,headline").eq("id", opts.signalId).maybeSingle() // ES/PT version of the same story
    : await db.from("watch_signals").select("id,headline").eq("article_id", articleId).maybeSingle();
  const { data: ev } = sig ? await db.from("source_evidence").select("body_text,evidence_kind,title,published_at").eq("signal_id", sig.id) : { data: [] };
  const fastTrack = fastTrackEligible(p as never, ((ev ?? []) as { evidence_kind?: string; body_text: string | null }[]).some((r) => r.evidence_kind === "full_source" && (r.body_text ?? "").length >= 200), !!opts.lowRiskSecondary);
  const evRows = (ev ?? []) as { body_text: string | null; evidence_kind?: string; title?: string | null; published_at?: string | null }[];
  const evidence = evRows.map((r) => `${r.evidence_kind === "full_source" ? `${r.title ?? ""} ${r.published_at ?? ""}` : ""}\n${r.body_text ?? ""}`).join("\n\n") + (opts.extraEvidence ? `\n\n${opts.extraEvidence}` : "");
  // Company-response search: the announcement itself, not court filings (a complaint or order recounts the party's past
  // conduct and marketing claims; it cannot contain the company's public response to the action). Fact checks still use all evidence.
  const announcement = evRows.filter((r) => r.evidence_kind !== "related_document").map((r) => r.body_text ?? "").join("\n\n");
  const reasons: string[] = [];
  const { data: site } = await db.from("site_settings").select("wordmark_text").maybeSingle();
  // The publication's own name and the attached source's own name are attribution, not claims.
  const selfNames = [(site as { wordmark_text?: string } | null)?.wordmark_text ?? "", p?.publication_name ?? ""].filter(Boolean);

  // 1. Company public response: search stored evidence and official company websites. Never invented.
  const { data: subs } = await db.from("article_companies").select("company_id,response_required,companies(legal_name,trade_name)").eq("article_id", articleId).eq("response_required", true);
  const { data: existing } = await db.from("article_responses").select("company_id,person_id").eq("article_id", articleId);
  const { count: peopleReq } = await db.from("article_people").select("person_id", { count: "exact", head: true }).eq("article_id", articleId).eq("response_required", true);
  if (peopleReq) reasons.push("person_response_requires_editor");
  const agency = [p?.publication_name ?? "", "Federal Trade Commission", "FTC"].filter(Boolean) as string[];
  const pending: { company_id: string; searched: string[] }[] = [];
  for (const s of (subs ?? []) as unknown as { company_id: string; companies: { legal_name: string; trade_name: string | null } | null }[]) {
    if ((existing ?? []).some((r) => r.company_id === s.company_id)) continue;
    const names = [s.companies?.legal_name ?? "", s.companies?.trade_name ?? ""].filter(Boolean);
    const searched = ["stored evidence package (announcement; court filings excluded from the response search)"];
    const stmt = findCompanyStatement(announcement, names);
    if (stmt) { reasons.push(`company_statement_in_evidence_needs_attribution — sentence in saved evidence: "${stmt}" — ${explainCompanyStatement(stmt, names)}`); continue; }
    const { data: doms } = await db.from("company_domains").select("normalized_domain").eq("company_id", s.company_id).neq("status", "rejected");
    let possible = false;
    for (const d of (doms ?? []) as { normalized_domain: string }[]) {
      for (const path of ["/", "/newsroom", "/news"]) {
        const url = `https://${d.normalized_domain}${path}`;
        const t = await fetchText(url);
        searched.push(`${url}${t == null ? " (unreachable)" : ""}`);
        if (t && (findCompanyStatement(t, names) || mentionsMatter(t, agency))) possible = true;
      }
    }
    if (possible) { reasons.push("possible_company_response_on_official_site"); continue; }
    if (!(doms ?? []).length) searched.push("no official website on record");
    pending.push({ company_id: s.company_id, searched });
  }

  // 2. Deterministic verification against stored evidence.
  reasons.push(...autoVerificationProblems({ title: a.title, dek: a.dek, bodyHtml: a.body_html ?? "", evidence, primaryTier: p?.tier ?? null, primaryVerified: p?.verification_status === "verified", enhanced, selfNames, fastTrack, sourceHeadline: (sig as { headline?: string } | null)?.headline ?? null }));
  if (reasons.length) { await log("NEEDS_EDITORIAL_REVIEW", { reasons, state, fast_track: fastTrack }); return { outcome: "needs_editorial_review", reasons, state }; }

  // Fast track: every remaining sentence matches the saved official article, so the writer's "To verify" list is
  // removed from the published text and kept in the audit log for editors.
  if (fastTrack && opts.publish !== false && withoutVerifySection(a.body_html ?? "") !== (a.body_html ?? "").trim()) {
    const items = verifyItems(a.body_html ?? "");
    const { error } = await db.from("articles").update({ body_html: withoutVerifySection(a.body_html ?? "") } as never).eq("id", articleId);
    if (error) { await log("NEEDS_EDITORIAL_REVIEW", { reasons: [`fast_track_body: ${error.message}`], state }); return { outcome: "needs_editorial_review", reasons: [error.message], state }; }
    await log("FAST_TRACK_VERIFY_LIST_RESOLVED", { items, primary: p?.publication_name ?? null });
  }

  for (const r of pending) {
    const { error } = await db.from("article_responses").insert({ article_id: articleId, company_id: r.company_id, response_status: "no_response", origin: "automatic", searched_locations: r.searched } as never);
    if (error) { await log("NEEDS_EDITORIAL_REVIEW", { reasons: [`response_record: ${error.message}`], state }); return { outcome: "needs_editorial_review", reasons: [error.message], state }; }
  }

  // 3. Workflow transitions through the existing guarded states.
  const move = async (to: string) => {
    const { error } = await db.from("articles").update({ state: to } as never).eq("id", articleId);
    if (error) throw new Error(error.message);
    state = to;
  };
  try {
    if (enhanced) {
      if (state === "draft" || state === "in_review") await move("pending_verification");
      const { error } = await db.rpc("engine_auto_verify" as never, { p_article: articleId, p_notes: "Automatic verification: every figure, name and quotation matches the stored official evidence; allegations attributed; legal status stated." } as never);
      if (error) throw new Error(error.message);
    }
    if (state !== "in_review") await move("in_review");
    const { data: blockers, error: be } = await db.rpc("article_publication_blockers", { p_article_id: articleId });
    if (be) throw new Error(be.message);
    if ((blockers as string[] | null)?.length) {
      await log("NEEDS_EDITORIAL_REVIEW", { reasons: blockers, state });
      return { outcome: "needs_editorial_review", reasons: blockers as string[], state };
    }
    if (opts.publish === false) {
      await log("AUTO_CHECKS_PASSED", { state, manual_run: true });
      return { outcome: "needs_editorial_review", reasons: [], state };
    }
    await move("published");
    await log("AUTO_PUBLISHED", { state });
    return { outcome: "published", reasons: [], state };
  } catch (e) {
    const m = (e as Error).message.slice(0, 400);
    await log("NEEDS_EDITORIAL_REVIEW", { reasons: [m], state });
    return { outcome: "needs_editorial_review", reasons: [m], state };
  }
}
