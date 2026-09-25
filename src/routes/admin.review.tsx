import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Guard, roleIn } from "@/components/admin/access";
import { Empty, ErrorState, Loading } from "@/components/admin/states";
import { dbMessage, must, sanitizeBody, type ArticleState } from "@/lib/articles";
import type { Role } from "@/lib/admin-access";
import { unsupportedClaims } from "@/lib/engine/grounding";

const BLOCKER_TEXT: Record<string, string> = {
  unresolved_verification_notes: 'The "To verify before publication" list is still in the text. Resolve each item, then remove the list in the full editor.',
  no_subject: "No company, person, country or public topic is linked to the article.",
  no_fallback_image: "No cover image: attach a licensed image with credit in the full editor (or give a linked topic a fallback image).",
  featured_image_alt_missing: "The cover image has no alt text in this language.",
  analysis_requires_custom_image: "Analysis articles need their own cover image.",
  enhanced_requires_pending_verification: "Sensitive story: it must pass through the verification stage before publication.",
  enhanced_requires_response_subject: "Sensitive story: a company or person must be marked as needing a response request.",
  missing_response_record: "Sensitive story: record the response request (and its outcome) for each company or person that needs one.",
  enhanced_primary_must_be_tier_a_or_b: "Sensitive story: the primary source must be tier A or B.",
  enhanced_requires_independent_source_or_tier_a_primary: "Sensitive story: add an independent verified source or use a tier A primary source.",
  primary_source_unverified: "The primary source has not been verified yet.",
  exactly_one_primary_source: "The article needs exactly one primary source.",
  author_inactive: "The author is missing or inactive.",
  empty_body: "The article text is empty.",
};
const RESPONSE_TEXT: Record<string, string> = { requested: "Requested — awaiting reply", received: "Response received", declined: "Declined to comment", no_response: "No response received (after request)" };

export const Route = createFileRoute("/admin/review")({
  validateSearch: z.object({ article: z.string().uuid().optional() }),
  head: () => ({ meta: [{ title: "Editorial review — MLM Globe admin" }, { name: "robots", content: "noindex" }] }),
  component: () => <Guard section="review" title="Editorial review">{(role) => <Review role={role} />}</Guard>,
});

const OPEN: ArticleState[] = ["draft", "pending_verification", "in_review"];
type Ent = { companies?: { id: string; name: string; why: string }[]; countries?: { id: string; name: string; iso: string }[] };

function Review({ role }: { role: Role }) {
  const { article } = Route.useSearch();
  const nav = Route.useNavigate();
  const queue = useQuery({
    queryKey: ["review-queue"],
    queryFn: () => must(supabase.from("watch_signals").select("id,headline,article_id,relevance_score,articles!inner(id,title,state,article_language,updated_at)").not("article_id", "is", null).in("articles.state", OPEN).order("updated_at", { ascending: false }).limit(100)),
  });
  const rows = queue.data ?? [];
  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
      <aside aria-label="Review queue">
        <h2 className="font-semibold">Queue ({rows.length})</h2>
        {queue.isLoading ? <Loading /> : queue.error ? <ErrorState error={queue.error} /> : !rows.length ? <Empty>No AI or converted drafts are waiting for review.</Empty> : (
          <ul className="mt-2 space-y-1 text-sm">{rows.map((r) => {
            const a = r.articles as unknown as { id: string; title: string; state: string; article_language: string };
            return <li key={r.id}><button type="button" onClick={() => nav({ search: { article: a.id } })} className={`w-full rounded border p-2 text-left ${article === a.id ? "border-primary" : ""}`}><span className="block font-medium">{a.title}</span><span className="text-xs">{a.state} · {a.article_language} · relevance {r.relevance_score ?? "—"}</span></button></li>;
          })}</ul>
        )}
      </aside>
      {article ? <Detail key={article} id={article} role={role} /> : <Empty>Select a draft from the queue.</Empty>}
    </div>
  );
}

function Detail({ id, role }: { id: string; role: Role }) {
  const qc = useQueryClient();
  const [msg, setMsg] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["review", id],
    queryFn: async () => {
      const art = await must(supabase.from("articles").select("id,title,slug,dek,body_html,state,article_language,seo_title,seo_description,authors(display_name)").eq("id", id).single());
      const sig = await must(supabase.from("watch_signals").select("id,headline,url,observed_at,summary,source_excerpt,relevance_score,relevance_label,relevance_explanation,entity_suggestions,ingest_channel,watchlist_items(label,tier)").eq("article_id", id).maybeSingle());
      const ev = sig ? await must(supabase.from("signal_evidence").select("id,url,headline,observed_at,watchlist_items(label)").eq("signal_id", sig.id)) : [];
      const src = await must(supabase.from("article_sources").select("role,sources(url,publication_name,tier)").eq("article_id", id));
      const cos = await must(supabase.from("article_companies").select("company_id,response_required,companies(legal_name,trade_name)").eq("article_id", id));
      const resp = await must(supabase.from("article_responses").select("company_id,person_id,response_status,requested_at,received_at").eq("article_id", id));
      const meta = await must(supabase.from("articles").select("editorial_risk,risk_reason,featured_image_id,media_assets(credit,rights_basis)").eq("id", id).single());
      const { data: blockers } = await supabase.rpc("article_publication_blockers", { p_article_id: id });
      return { art, sig, ev, src, cos, resp, meta, blockers: (blockers ?? []) as string[] };
    },
  });
  const [seoT, setSeoT] = useState(""); const [seoD, setSeoD] = useState("");
  useEffect(() => { if (q.data) { setSeoT(q.data.art.seo_title ?? ""); setSeoD(q.data.art.seo_description ?? ""); } }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error} />;
  const { art, sig, ev, src, cos, resp, meta, blockers } = q.data;
  const recheck = sig ? unsupportedClaims(`${art.title} ${art.dek ?? ""}`, `${sig.headline} ${sig.source_excerpt ?? sig.summary ?? ""} ${(sig.watchlist_items as unknown as { label: string } | null)?.label ?? ""}`) : [];
  const img = meta.media_assets as unknown as { credit: string | null; rights_basis: string | null } | null;
  const ent = (sig?.entity_suggestions ?? {}) as Ent;
  const w = sig?.watchlist_items as unknown as { label: string; tier: string } | null;
  const canDecide = roleIn(role, ["admin", "editor"]);
  const move = async (to: ArticleState, label: string) => {
    setMsg(null);
    const { error } = await supabase.from("articles").update({ state: to }).eq("id", id);
    setMsg(error ? dbMessage(error) : `${label}: article is now "${to}". Nothing was published.`);
    qc.invalidateQueries({ queryKey: ["review", id] }); qc.invalidateQueries({ queryKey: ["review-queue"] });
  };
  const saveSeo = async () => {
    const { error } = await supabase.from("articles").update({ seo_title: seoT.trim() || null, seo_description: seoD.trim() || null } as never).eq("id", id);
    setMsg(error ? dbMessage(error) : "SEO fields saved."); qc.invalidateQueries({ queryKey: ["review", id] });
  };
  const s = art.state as ArticleState;
  return (
    <div className="space-y-3">
      {msg && <p role="status" className="rounded border p-2 text-sm">{msg}</p>}
      <div className="grid gap-4 xl:grid-cols-2">
        <section aria-label="Original source" className="space-y-2 rounded border p-3 text-sm">
          <h2 className="font-semibold">Original source</h2>
          {!sig ? <Empty>No linked signal.</Empty> : <>
            <p><strong>{w?.label}</strong> ({w?.tier}) · channel {sig.ingest_channel}</p>
            <p>URL: {sig.url ? <a className="underline break-all" href={sig.url} target="_blank" rel="noreferrer noopener">{sig.url}</a> : "—"}</p>
            <p>Publication/detection date: {new Date(sig.observed_at).toLocaleString()}</p>
            <p>Detected story: <em>{sig.headline}</em></p>
            <p>Relevance: {sig.relevance_score ?? "—"} ({sig.relevance_label ?? "—"}) — {sig.relevance_explanation ?? "no explanation stored"}</p>
            <p>Companies: {ent.companies?.length ? ent.companies.map((c) => `${c.name} (${c.why})`).join(", ") : "none suggested"}</p>
            <p>Countries/markets: {ent.countries?.length ? ent.countries.map((c) => `${c.name} (${c.iso})`).join(", ") : "none suggested"}</p>
            <p>People: none suggested (people are matched by editors).</p>
            <h3 className="font-semibold">Saved source text</h3>
            <p className="max-h-96 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-xs">{sig.source_excerpt ?? sig.summary ?? "—"}</p>
            <h3 className="font-semibold">Evidence ({ev.length})</h3>
            <ul className="list-disc pl-5 text-xs">{ev.map((e) => <li key={e.id}><a className="underline break-all" href={e.url} target="_blank" rel="noreferrer noopener">{e.headline ?? e.url}</a> — {(e.watchlist_items as { label: string } | null)?.label}</li>)}</ul>
          </>}
          <h3 className="font-semibold">Attached article sources</h3>
          <ul className="list-disc pl-5 text-xs">{src.length ? src.map((x, i) => { const so = x.sources as unknown as { url: string; publication_name: string; tier: string }; return <li key={i}>{x.role}: {so.publication_name} ({so.tier}) — {so.url}</li>; }) : <li>none</li>}</ul>
        </section>
        <section aria-label="AI draft" className="space-y-2 rounded border p-3 text-sm">
          <h2 className="font-semibold">Draft</h2>
          <p>State: <strong>{s}</strong> · Language: {art.article_language} · Author: {(art.authors as { display_name: string } | null)?.display_name ?? "—"}</p>
          <p className="text-xs">Slug: {art.slug} · Canonical: /{art.article_language}/{art.article_language === "es" ? "noticias" : "news"}/{art.slug} (set automatically from language and slug; private until published)</p>
          {/<h2>(To verify before publication|Pendiente de verificar)<\/h2>/.test(art.body_html ?? "") && <p role="note" className="rounded border border-destructive p-2 text-xs">This draft still has "To verify before publication" items. It cannot be published until they are resolved and removed in the full editor.</p>}
          <h3 className="text-lg font-semibold">{art.title}</h3>
          {art.dek && <p className="italic">{art.dek}</p>}
          <div className="prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: sanitizeBody(art.body_html ?? "") }} />
          <label className="block">SEO title ({seoT.length}/70)<input className="w-full rounded border p-1" maxLength={70} value={seoT} onChange={(e) => setSeoT(e.target.value)} /></label>
          <label className="block">SEO description ({seoD.length}/170)<textarea className="w-full rounded border p-1" maxLength={170} value={seoD} onChange={(e) => setSeoD(e.target.value)} /></label>
          <button type="button" className="rounded border px-2" onClick={saveSeo}>Save SEO</button>
          <a className="ml-3 underline" href={`/admin/articles/${id}`}>Open full editor</a>
          <p className="text-xs">New AI drafts are generated manually from Signals (choose the detection, an active author and the language, then click Generate).</p>
        </section>
      </div>
      <section aria-label="Publication readiness" className="space-y-2 rounded border p-3 text-sm">
        <h2 className="font-semibold">Publication readiness</h2>
        <p>Linked companies: {cos.length ? cos.map((c) => { const co = c.companies as unknown as { legal_name: string; trade_name: string | null }; return `${co.trade_name ?? co.legal_name}${c.response_required ? " (response required)" : ""}`; }).join(", ") : "none"}{ent.companies?.length ? ` · detection match: ${ent.companies.map((c) => `${c.name} by ${c.why}`).join(", ")}` : ""}</p>
        <p>Sensitive story: {meta.editorial_risk === "enhanced" ? `yes — ${meta.risk_reason ?? "enhanced verification"}` : "no (routine)"}</p>
        <p>Response requests: {cos.filter((c) => c.response_required).length === 0 ? "not applicable" : cos.filter((c) => c.response_required).map((c) => { const r = resp.find((x) => x.company_id === c.company_id); const co = c.companies as unknown as { legal_name: string; trade_name: string | null }; return `${co.trade_name ?? co.legal_name}: ${r ? `${RESPONSE_TEXT[r.response_status] ?? r.response_status}${r.requested_at ? `, requested ${new Date(r.requested_at).toLocaleDateString()}` : ""}` : "not requested yet"}`; }).join("; ")}</p>
        <p>Cover image: {meta.featured_image_id ? `attached${img?.credit ? ` — credit: ${img.credit}` : " — no credit recorded"}` : "none attached"}</p>
        <p>Headline check (current rules): {recheck.length ? `needs attention — ${recheck.join("; ")}` : "no unsupported names, figures or quotes found"}</p>
        {blockers.length ? <><p className="font-semibold">Publication is blocked because:</p><ul className="list-disc pl-5">{blockers.map((b) => <li key={b}>{BLOCKER_TEXT[b] ?? b}</li>)}</ul><p className="text-xs">Response requests, subjects and the cover image are managed in the full editor.</p></> : <p>No publication blockers. Publishing still requires an editor in the full editor.</p>}
      </section>
      {canDecide && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Review decision">
          <button type="button" className="rounded border px-3 py-1" disabled={!["draft", "pending_verification"].includes(s)} onClick={() => move("in_review", "Approved")}>Approve (move to review)</button>
          <button type="button" className="rounded border px-3 py-1" disabled={!["in_review", "pending_verification"].includes(s)} onClick={() => move("draft", "Sent back")}>Send back for revision</button>
          <button type="button" className="rounded border px-3 py-1 text-destructive" onClick={() => { if (confirm("Reject and retire this draft?")) void move("retired", "Rejected"); }}>Reject</button>
          <p className="w-full text-xs">Approval never publishes. Publishing stays in the article editor, where every publication rule applies.</p>
        </div>
      )}
    </div>
  );
}
