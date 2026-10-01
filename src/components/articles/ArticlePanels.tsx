import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Role } from "@/lib/admin-access";
import {
  ADVISORY_TEXT, BLOCKER_TEXT, FORCING_TEXT, NON_PRIMARY_ROLES, RESPONSE_PERSON_TYPES, RESPONSE_STATUSES,
  allowedTargets, canPublish, dbMessage, must, normalizeHeadline, sanitizeBody, tierLabel,
  type ArticleState, type ResponseStatus, type SourceRole,
} from "@/lib/articles";
import { ArticlePublicView, citationSentence, type PublicCitation } from "./ArticlePublicView";
import { Box } from "./ArticleEditor";

type Src = { id: string; publication_name: string; source_title: string | null; tier: string; verification_status: string; source_type: string; url: string };

export async function loadArticleBundle(id: string) {
  const one = <T,>(p: PromiseLike<{ data: T; error: unknown }>) => must(p);
  const soft = async <T,>(p: PromiseLike<{ data: T | null; error: unknown }>, fb: T) => { const r = await p; return r.error ? fb : (r.data ?? fb); };
  const [article, sources, companies, people, countries, topics, responses, blockers, advisories, forcing, translations, corrections, signals] = await Promise.all([
    one(supabase.from("articles").select("*, authors(display_name)").eq("id", id).maybeSingle()),
    one(supabase.from("article_sources").select("id,role,source_id,sources(id,publication_name,source_title,tier,verification_status,source_type,url)").eq("article_id", id)),
    one(supabase.from("article_companies").select("company_id,response_required,companies(id,legal_name,trade_name,is_public)").eq("article_id", id)),
    one(supabase.from("article_people").select("person_id,response_required,people(id,full_name,person_type,is_public)").eq("article_id", id)),
    one(supabase.from("article_countries").select("country_id,countries(name_en)").eq("article_id", id)),
    one(supabase.from("article_topics").select("topic_id").eq("article_id", id)),
    soft(supabase.from("article_responses").select("*").eq("article_id", id), [] as never[]),
    one(supabase.rpc("article_publication_blockers", { p_article_id: id })),
    one(supabase.rpc("article_advisories", { p_article_id: id })),
    one(supabase.rpc("article_forcing_conditions", { p_article_id: id })),
    one(supabase.from("translations").select("id,source_article_id,target_article_id").or(`source_article_id.eq.${id},target_article_id.eq.${id}`)),
    soft(supabase.from("article_corrections").select("id,corrected_at,correction_text").eq("article_id", id).order("corrected_at"), [] as { id: string; corrected_at: string; correction_text: string }[]),
    soft(supabase.from("watch_signals").select("id,headline,requires_legal_review,status,watchlist_items(tier,label,is_competitor)").eq("article_id", id), [] as never[]),
  ]);
  return {
    article, sources: sources as unknown as { id: string; role: SourceRole; source_id: string; sources: Src }[],
    companies, people, countries, topics, responses: responses as { id: string; company_id: string | null; person_id: string | null; response_status: ResponseStatus; requested_at: string | null; received_at: string | null; response_text: string | null; contact_method: string | null; contact_name: string | null; contact_address: string | null; wait_override_reason: string | null; wait_override_at: string | null }[],
    blockers: blockers ?? [], advisories: advisories ?? [], forcing: forcing ?? [], translations, corrections, signals: signals as { id: string; headline: string; requires_legal_review: boolean; status: string }[],
  };
}
type Bundle = Awaited<ReturnType<typeof loadArticleBundle>>;

function Tier({ t }: { t: string }) {
  return <span className="ml-1 inline-block rounded border px-1.5 text-xs font-semibold" aria-label={`Evidential ${tierLabel(t)}`}>{tierLabel(t)}</span>;
}

function useRun(id: string) {
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setErr(null); setBusy(true);
    try { await fn(); } catch (e) { setErr(dbMessage(e)); }
    setBusy(false);
    qc.invalidateQueries({ queryKey: ["article", id] });
  };
  return { err, busy, run, Err: () => (err ? <p role="alert" className="mt-2 text-sm text-destructive">{err}</p> : null) };
}

type FormLike = { title: string; dek: string; body_html: string; format: string; nature: string | null; article_language: "en" | "es" | "pt" | "de" | "fr" };

export function ArticlePanels({ id, role, bundle, form, imageMissing }: { id: string; role: Role | null; bundle: Bundle; form: FormLike; imageMissing: boolean }) {
  const a = bundle.article!;
  const primary = bundle.sources.find((s) => s.role === "primary");
  const enhanced = a.editorial_risk === "enhanced";
  const recommendations = bundle.advisories.map((c) => {
    if (c === "custom_image_recommended" && enhanced && a.format === "news")
      return "Recommended for enhanced news: add a custom image. Publication is allowed; the topic or site-wide fallback image will be used.";
    return ADVISORY_TEXT[c] ?? c;
  });
  const citations: PublicCitation[] = bundle.sources.filter((s) => ["primary", "attribution"].includes(s.role))
    .map((s) => ({ publication_name: s.sources.publication_name, source_title: s.sources.source_title, url: s.sources.url, role: s.role, tier: s.sources.tier }));
  return (
    <>
      <Box title="Readiness (internal only)">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded border border-destructive p-3">
            <h3 className="font-semibold">Blocking requirements ({bundle.blockers.length})</h3>
            {bundle.blockers.length === 0 ? <p className="text-sm">None. The database will accept publication.</p> : (
              <ul className="list-disc pl-5 text-sm">{bundle.blockers.map((b) => <li key={b}>{BLOCKER_TEXT[b] ?? b} <code className="text-xs">{b}</code></li>)}</ul>
            )}
          </div>
          <div className="rounded border p-3">
            <h3 className="font-semibold">Internal recommendations ({recommendations.length})</h3>
            <p className="text-xs text-muted-foreground">Advisory only: never blocks Publish, never changes state, never public.</p>
            <ul className="list-disc pl-5 text-sm">{recommendations.map((r) => <li key={r}>{r}</li>)}</ul>
          </div>
        </div>
        {imageMissing && a.format !== "analysis" && <p className="mt-2 text-xs text-muted-foreground">No custom image selected.</p>}
      </Box>
      <WorkflowPanel id={id} role={role} a={a} blocked={bundle.blockers.length > 0} />
      <RiskPanel id={id} role={role} bundle={bundle} />
      <VerificationPanel id={id} role={role} state={a.state} />
      <SourcesPanel id={id} role={role} bundle={bundle} title={form.title} />
      <SubjectsPanel id={id} role={role} bundle={bundle} />
      {["admin", "editor", "reviewer"].includes(role ?? "") && <SignalsPanel id={id} bundle={bundle} hasPrimary={!!primary} />}
      <TranslationPanel id={id} role={role} bundle={bundle} />
      <CorrectionsPanel id={id} role={role} bundle={bundle} />
      <Box title="Public preview">
        <p className="mb-3 text-xs text-muted-foreground">Rendered with the public article component. Unsaved edits are shown; readiness and internal data are never included.</p>
        <div className="rounded border p-4">
          <ArticlePublicView language={form.article_language} title={form.title} dek={form.dek || null} bodyHtml={sanitizeBody(form.body_html)}
            nature={(form.nature ?? "editorial") as "editorial" | "partner"} authorName={(a.authors as { display_name: string } | null)?.display_name ?? null}
            publishedAt={a.published_at} updatedAt={a.published_at ? a.updated_at : null} citations={citations} corrections={bundle.corrections} />
        </div>
      </Box>
    </>
  );
}

function WorkflowPanel({ id, role, a, blocked }: { id: string; role: Role | null; a: NonNullable<Bundle["article"]>; blocked: boolean }) {
  const { run, busy, Err } = useRun(id);
  const targets = allowedTargets(role, a.state as ArticleState);
  return (
    <Box title="Workflow">
      <p className="mb-2 text-sm">Current state: <strong>{a.state}</strong></p>
      <div className="flex flex-wrap gap-2">
        {targets.length === 0 && <p className="text-sm text-muted-foreground">No transitions available to your role.</p>}
        {targets.map((t) => {
          const needsReady = t === "published" || t === "scheduled";
          const dis = busy || (needsReady && blocked) || (t === "scheduled" && !a.scheduled_for);
          return (
            <button key={t} type="button" disabled={dis} className="rounded border px-3 py-1 disabled:opacity-50"
              onClick={() => run(() => must(supabase.from("articles").update({ state: t }).eq("id", id)))}>
              {t === "published" ? "Publish" : t === "scheduled" ? "Schedule" : `Move to ${t}`}
            </button>
          );
        })}
      </div>
      {blocked && targets.some((t) => t === "published" || t === "scheduled") && <p className="mt-2 text-sm">Publish and Schedule are disabled until every blocking requirement is resolved.</p>}
      <Err />
    </Box>
  );
}

const VERIFICATION_LABEL: Record<string, string> = {
  none: "Not completed", completed: "Verification completed", failed: "Verification failed", invalidated: "Invalidated by a later change to headline, summary, body or main source",
};

/** Explicit sign-off. Only editors/admins can record it; the database enforces the same rule. */
export function VerificationPanel({ id, role, state }: { id: string; role: Role | null; state: string }) {
  const qc = useQueryClient();
  const { run, busy, Err } = useRun(id);
  const [notes, setNotes] = useState("");
  const v = useQuery({
    queryKey: ["verification", id],
    queryFn: async () => ({
      state: (await must(supabase.rpc("article_verification_state" as never, { p_article: id } as never))) as unknown as string,
      last: (await supabase.from("article_verifications" as never).select("outcome,notes,verified_at,verified_by,profiles:verified_by(full_name)").eq("article_id", id).order("verified_at", { ascending: false }).limit(1)).data?.[0] as
        { outcome: string; notes: string; verified_at: string; profiles: { full_name: string | null } | null } | undefined,
    }),
  });
  const can = role === "admin" || role === "editor";
  const act = (fn: "complete_article_verification" | "fail_article_verification") => run(async () => {
    await must(supabase.rpc(fn as never, (fn === "complete_article_verification" ? { p_article: id, p_notes: notes } : { p_article: id, p_reason: notes }) as never));
    setNotes(""); qc.invalidateQueries({ queryKey: ["verification", id] });
  });
  return (
    <Box title="Verification sign-off (internal)">
      <p className="text-sm">Status: <strong>{VERIFICATION_LABEL[v.data?.state ?? "none"] ?? v.data?.state}</strong></p>
      {v.data?.last && <p className="text-xs text-muted-foreground">Last outcome: {v.data.last.outcome} by {v.data.last.profiles?.full_name ?? "unknown"} on {new Date(v.data.last.verified_at).toLocaleString()} — {v.data.last.notes}</p>}
      <p className="mt-1 text-xs text-muted-foreground">Passing through the verification stage is not enough; sensitive stories need this sign-off, recorded while the article is in pending verification.</p>
      {can ? (
        <div className="mt-2">
          <label className="block text-sm">Verification notes / failure reason (min. 10 characters)
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="block w-full rounded border px-2" /></label>
          <div className="mt-1 flex gap-2">
            <button type="button" disabled={busy || state !== "pending_verification" || notes.trim().length < 10} className="rounded border px-3 py-1 disabled:opacity-50"
              onClick={() => window.confirm("Record VERIFICATION COMPLETED under your name?") && act("complete_article_verification")}>Mark verification completed</button>
            <button type="button" disabled={busy || !["pending_verification", "in_review"].includes(state) || notes.trim().length < 10} className="rounded border px-3 py-1 disabled:opacity-50"
              onClick={() => window.confirm("Record verification FAILED and return the article to draft?") && act("fail_article_verification")}>Verification failed</button>
          </div>
        </div>
      ) : <p className="mt-2 text-xs">Only an editor or admin can record the verification outcome.</p>}
      <Err />
    </Box>
  );
}

function RiskPanel({ id, role, bundle }: { id: string; role: Role | null; bundle: Bundle }) {
  const a = bundle.article!;
  const { run, busy, Err } = useRun(id);
  const [reason, setReason] = useState("");
  const enhanced = a.editorial_risk === "enhanced";
  const guard19 = bundle.blockers.filter((b) => b.startsWith("enhanced_") || b === "missing_response_record");
  return (
    <Box title="Editorial risk (internal)">
      <p className="text-sm">Risk: <strong>{a.editorial_risk}</strong>{a.risk_lowered_at && <> · lowered {new Date(a.risk_lowered_at).toLocaleString()}</>}</p>
      {bundle.forcing.length > 0 && (
        <div role="status" className="mt-2 rounded border p-2 text-sm">
          <strong>Enhanced risk was triggered automatically:</strong>
          <ul className="list-disc pl-5">{bundle.forcing.map((c) => <li key={c}>{FORCING_TEXT[c] ?? c}</li>)}</ul>
        </div>
      )}
      {a.risk_reason && <p className="mt-2 text-sm">Stored reason: {a.risk_reason}</p>}
      {!enhanced && (
        <button type="button" disabled={busy} className="mt-2 rounded border px-3 py-1" onClick={() => run(() => must(supabase.from("articles").update({ editorial_risk: "enhanced" }).eq("id", id)))}>Mark enhanced</button>
      )}
      {enhanced && (
        <>
          <h3 className="mt-3 font-semibold">Missing enhanced conditions</h3>
          {guard19.length === 0 ? <p className="text-sm">All enhanced conditions are met.</p> :
            <ul className="list-disc pl-5 text-sm">{guard19.map((b) => <li key={b}>{BLOCKER_TEXT[b] ?? b}</li>)}</ul>}
          {canPublish(role) && bundle.forcing.length === 0 ? (
            <div className="mt-3">
              <label className="block text-sm">Reason for lowering to routine (min. 20 characters, stored and logged)
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="block w-full rounded border px-2 py-1" />
              </label>
              <button type="button" disabled={busy || reason.trim().length < 20} className="mt-2 rounded border px-3 py-1 disabled:opacity-50"
                onClick={() => run(() => must(supabase.from("articles").update({ editorial_risk: "routine", risk_reason: reason.trim() }).eq("id", id)))}>Lower to routine</button>
            </div>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              {bundle.forcing.length > 0 ? "Cannot be lowered while a forcing trigger applies." : "Only editors and admins may lower risk."}
            </p>
          )}
        </>
      )}
      <Err />
    </Box>
  );
}

function SourcesPanel({ id, role, bundle, title }: { id: string; role: Role | null; bundle: Bundle; title: string }) {
  const { run, busy, Err } = useRun(id);
  const [q, setQ] = useState("");
  const [addRole, setAddRole] = useState<SourceRole>("attribution");
  const enhanced = bundle.article!.editorial_risk === "enhanced";
  const primary = bundle.sources.find((s) => s.role === "primary");
  const search = useQuery({
    queryKey: ["src-search", q], enabled: q.trim().length >= 2 && role !== "commercial",
    queryFn: () => must(supabase.from("sources").select("id,publication_name,source_title,tier,verification_status,source_type,url")
      .or(`publication_name.ilike.%${q.replace(/[,()%]/g, "")}%,url.ilike.%${q.replace(/[,()%]/g, "")}%,source_title.ilike.%${q.replace(/[,()%]/g, "")}%`).limit(20)),
  });
  const indep = useQuery({
    queryKey: ["indep", id, primary?.source_id, bundle.sources.map((s) => s.source_id).join()], enabled: enhanced && !!primary,
    queryFn: async () => Object.fromEntries(await Promise.all(bundle.sources.filter((s) => s.role !== "primary").map(async (s) =>
      [s.source_id, await must(supabase.rpc("sources_independent", { p_a: primary!.source_id, p_b: s.source_id }))] as const))),
  });
  // Atomic RPC keeps articles.primary_source_id and the single primary article_sources row in one transaction.
  const setPrimary = (sourceId: string) => run(() => must((supabase.rpc as unknown as (n: string, a: object) => PromiseLike<{ data: unknown; error: unknown }>)("set_article_primary_source", { p_article_id: id, p_source_id: sourceId })));
  const tierD = bundle.sources.filter((s) => s.sources.tier === "tier_d");
  return (
    <Box title="Sources">
      {role === "commercial" && <p className="text-sm text-muted-foreground">Your role has no source registry access.</p>}
      <h3 className="font-semibold">Primary source</h3>
      {primary ? (
        <p className="text-sm">{primary.sources.publication_name} — {primary.sources.source_title ?? primary.sources.url}<Tier t={primary.sources.tier} /> · {primary.sources.verification_status}</p>
      ) : <p className="text-sm">None selected.</p>}
      <h3 className="mt-3 font-semibold">Attached sources</h3>
      <ul className="text-sm">
        {bundle.sources.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-2 border-b py-1">
            <span>{s.sources.publication_name} — {s.sources.source_title ?? s.sources.url}</span><Tier t={s.sources.tier} />
            <span className="text-xs">{s.sources.source_type} · {s.sources.verification_status}</span>
            {s.role === "primary" ? <strong className="text-xs">primary</strong> : (
              <>
                <select aria-label="Source role" value={s.role} disabled={busy} onChange={(e) => run(() => must(supabase.from("article_sources").update({ role: e.target.value as SourceRole }).eq("id", s.id)))} className="rounded border text-xs">
                  {NON_PRIMARY_ROLES.map((r) => <option key={r}>{r}</option>)}
                </select>
                <button type="button" className="text-xs underline" disabled={busy} onClick={() => setPrimary(s.source_id)}>Make primary</button>
                <button type="button" className="text-xs underline" disabled={busy} onClick={() => run(() => must(supabase.from("article_sources").delete().eq("id", s.id)))}>Remove</button>
                {enhanced && primary && indep.data && <span className="text-xs">{indep.data[s.source_id] ? "independent of primary" : "NOT independent of primary"}</span>}
              </>
            )}
          </li>
        ))}
      </ul>
      {role !== "commercial" && (
        <div className="mt-3">
          <label className="block text-sm">Find a source
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Publication, URL or headline" className="block w-full rounded border px-2 py-1" />
          </label>
          <label className="mt-1 block text-sm">Attach additional source as{" "}
            <select value={addRole} onChange={(e) => setAddRole(e.target.value as SourceRole)} className="rounded border">{NON_PRIMARY_ROLES.map((r) => <option key={r}>{r}</option>)}</select>
          </label>
          <ul className="text-sm">
            {search.data?.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 py-1">
                <span>{s.publication_name} — {s.source_title ?? s.url}</span><Tier t={s.tier} /><span className="text-xs">{s.verification_status}</span>
                <button type="button" className="text-xs underline" disabled={busy} onClick={() => setPrimary(s.id)}>Set as primary</button>
                <button type="button" className="text-xs underline" disabled={busy} onClick={() => run(() => must(supabase.from("article_sources").insert({ article_id: id, source_id: s.id, role: addRole })))}>Attach as {addRole}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {tierD.length > 0 && (
        <div className="mt-4 rounded border p-3">
          <h3 className="font-semibold">Tier D citation</h3>
          <p className="text-sm">Citing another outlet is permitted and expected. Copying its headline is not: the article headline must be original.</p>
          {tierD.map((s) => {
            const same = normalizeHeadline(title) === normalizeHeadline(s.sources.source_title);
            return (
              <dl key={s.id} className="mt-2 text-sm">
                <dt className="font-semibold">Publication</dt><dd>{s.sources.publication_name}</dd>
                <dt className="font-semibold">Source headline</dt><dd>{s.sources.source_title ?? "— missing —"}</dd>
                <dt className="font-semibold">Public sentence</dt><dd>{citationSentence({ publication_name: s.sources.publication_name, source_title: s.sources.source_title, url: s.sources.url, role: s.role, tier: "tier_d" }, bundle.article!.article_language)}</dd>
                {same && <dd role="alert" className="text-destructive">Publish is blocked: your headline matches this source’s headline after normalization. Write an original headline.</dd>}
              </dl>
            );
          })}
        </div>
      )}
      <Err />
    </Box>
  );
}

const CONTACT_METHODS = [["email", "Email"], ["contact_form", "Contact form"], ["phone", "Phone"], ["press_portal", "Press/media portal"], ["other", "Other"]] as const;
const WAIT_HOURS = 48;

/** Records a real, manually entered response request. Nothing is sent from here. */
function RequestForm({ id, col, subjectId, run, busy }: { id: string; col: "company_id" | "person_id"; subjectId: string; run: ReturnType<typeof useRun>["run"]; busy: boolean }) {
  const [f, setF] = useState({ at: "", method: "", name: "", address: "", notes: "" });
  return (
    <div className="ml-4 mt-1 rounded border p-2 text-xs">
      <p className="font-semibold">Response status: not requested</p>
      <p className="text-muted-foreground">Contact the company yourself, then record the request here. This does not send anything.</p>
      <div className="mt-1 flex flex-wrap items-end gap-2">
        <label>Requested at * <input type="datetime-local" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} className="rounded border" /></label>
        <label>Contact method * <select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} className="rounded border"><option value="">—</option>{CONTACT_METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label>Contact name <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="rounded border" /></label>
        <label>Address / handle <input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} className="rounded border" /></label>
        <label>Internal notes <input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="rounded border" /></label>
        <button type="button" disabled={busy || !f.at || !f.method} className="rounded border px-2 disabled:opacity-50" onClick={() => run(() => must(supabase.from("article_responses").insert({
          article_id: id, [col]: subjectId, response_status: "requested", requested_at: new Date(f.at).toISOString(),
          contact_method: f.method, contact_name: f.name.trim() || null, contact_address: f.address.trim() || null, internal_notes: f.notes.trim() || null,
        } as never)))}>Record request</button>
      </div>
    </div>
  );
}

function ResponseRow({ id, r, run, busy, role, enhanced }: { id: string; r: Bundle["responses"][number]; run: ReturnType<typeof useRun>["run"]; busy: boolean; role: Role | null; enhanced: boolean }) {
  const [s, setS] = useState({ status: r.response_status, rec: r.received_at?.slice(0, 16) ?? "", text: r.response_text ?? "", reason: "" });
  const reqAt = r.requested_at ? new Date(r.requested_at) : null;
  const waitEnds = reqAt ? new Date(reqAt.getTime() + WAIT_HOURS * 3600_000) : null;
  const waiting = enhanced && !!waitEnds && Date.now() < waitEnds.getTime();
  const canOverride = role === "admin" || role === "editor";
  const next: ResponseStatus[] = r.response_status === "requested" ? ["requested", "received", "declined", "no_response"]
    : r.response_status === "received" ? ["received"] : [r.response_status, "received"];
  const needsOverride = s.status === "no_response" && r.response_status !== "no_response" && waiting;
  function save() {
    if (needsOverride) {
      if (!canOverride) return;
      if (s.reason.trim().length < 15) return alert("Override reason must be at least 15 characters.");
      if (!window.confirm(`Override the ${WAIT_HOURS}-hour waiting period and record "No response received"? This is logged with your name.`)) return;
    }
    return run(() => must(supabase.from("article_responses").update({
      response_status: s.status, received_at: s.rec ? new Date(s.rec).toISOString() : null, response_text: s.text.trim() || null,
      ...(needsOverride ? { wait_override_reason: s.reason.trim() } : {}),
    } as never).eq("id", r.id).eq("article_id", id)));
  }
  return (
    <div className="ml-4 mt-1 space-y-1 text-xs">
      <p>Requested {reqAt?.toLocaleString() ?? "—"} via {r.contact_method ?? "—"}{r.contact_name ? ` · ${r.contact_name}` : ""}{r.contact_address ? ` · ${r.contact_address}` : ""}</p>
      {waitEnds && enhanced && <p>Waiting period ends {waitEnds.toLocaleString()}{waiting ? " (still running)" : " (elapsed)"}</p>}
      {r.wait_override_at && <p>Waiting period overridden {new Date(r.wait_override_at).toLocaleString()}: {r.wait_override_reason}</p>}
      <div className="flex flex-wrap items-end gap-2">
        <label>Status <select value={s.status} onChange={(e) => setS({ ...s, status: e.target.value as ResponseStatus })} className="rounded border">{next.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
        {(s.status === "received" || s.status === "declined") && <label>Received <input type="datetime-local" value={s.rec} onChange={(e) => setS({ ...s, rec: e.target.value })} className="rounded border" /></label>}
        {s.status === "received" && <label>Response text <input value={s.text} onChange={(e) => setS({ ...s, text: e.target.value })} className="rounded border" /></label>}
        {needsOverride && (canOverride
          ? <label>Override reason * <input value={s.reason} onChange={(e) => setS({ ...s, reason: e.target.value })} className="rounded border" /></label>
          : <span className="text-destructive">Only an editor or admin can record this before the waiting period ends.</span>)}
        <button type="button" disabled={busy || (needsOverride && !canOverride)} className="rounded border px-2 disabled:opacity-50" onClick={save}>Save response</button>
      </div>
    </div>
  );
}

function SubjectsPanel({ id, role, bundle }: { id: string; role: Role | null; bundle: Bundle }) {
  const { run, busy, Err } = useRun(id);
  const [cq, setCq] = useState(""); const [pq, setPq] = useState("");
  const clean = (s: string) => s.replace(/[,()%]/g, "");
  const noEntities = role === "commercial";
  const canMark = ["admin", "editor", "reviewer", "author"].includes(role ?? "");
  const enhanced = bundle.article?.editorial_risk === "enhanced";
  const companies = useQuery({ queryKey: ["co-search", cq], enabled: cq.length >= 2 && !noEntities, queryFn: () => must(supabase.from("companies").select("id,legal_name,trade_name").or(`legal_name.ilike.%${clean(cq)}%,trade_name.ilike.%${clean(cq)}%`).limit(15)) });
  const people = useQuery({ queryKey: ["pe-search", pq], enabled: pq.length >= 2 && !noEntities, queryFn: () => must(supabase.from("people").select("id,full_name,person_type").ilike("full_name", `%${clean(pq)}%`).limit(15)) });
  const countries = useQuery({ queryKey: ["ref-countries"], queryFn: () => must(supabase.from("countries").select("id,name_en").order("name_en")) });
  const topics = useQuery({ queryKey: ["ref-topics"], queryFn: () => must(supabase.from("topics").select("id,name_en,is_public").eq("active", true).order("name_en")) });
  const eligible = useQuery({
    queryKey: ["eligible", id, bundle.people.map((p) => p.person_id).join()],
    queryFn: async () => Object.fromEntries(await Promise.all(bundle.people.map(async (p) => [p.person_id, (await supabase.rpc("person_public_eligible", { p_person_id: p.person_id })).data ?? false] as const))),
  });
  const respFor = (k: "company_id" | "person_id", v: string) => bundle.responses.find((r) => r[k] === v);

  function mark(kind: "company" | "person", subjectId: string, on: boolean) {
    const tbl = kind === "company" ? "article_companies" : "article_people";
    const col = kind === "company" ? "company_id" : "person_id";
    // Marking only flags the subject; a request is recorded separately once it has actually been made.
    return run(() => must(supabase.from(tbl).update({ response_required: on }).eq("article_id", id).eq(col as never, subjectId)));
  }

  return (
    <Box title="Subjects">
      <p className="mb-2 text-xs text-muted-foreground">Readiness is met by one company, person, country or active public topic. Only marked subjects need a response.</p>
      {noEntities ? <p className="text-sm text-muted-foreground">Your role has no company or person access.</p> : (
        <>
          <h3 className="font-semibold">Companies</h3>
          <ul className="text-sm">{bundle.companies.map((c) => {
            const r = respFor("company_id", c.company_id);
            return (
              <li key={c.company_id} className="border-b py-1">
                {c.companies?.trade_name || c.companies?.legal_name}
                {canMark && <label className="ml-3 text-xs"><input type="checkbox" checked={c.response_required} disabled={busy || (c.response_required && !!r)} onChange={(e) => mark("company", c.company_id, e.target.checked)} /> response required</label>}
                {c.response_required && r && <span className="ml-2 text-xs">(response workflow started)</span>}
                <button type="button" className="ml-3 text-xs underline disabled:opacity-50" disabled={busy || c.response_required || !!r}
                  title={c.response_required || r ? "Clear the response workflow first" : undefined}
                  onClick={() => run(() => must(supabase.from("article_companies").delete().eq("article_id", id).eq("company_id", c.company_id)))}>Remove</button>
                {r ? <ResponseRow id={id} r={r} run={run} busy={busy} role={role} enhanced={enhanced} /> : c.response_required && canMark && <RequestForm id={id} col="company_id" subjectId={c.company_id} run={run} busy={busy} />}
              </li>
            );
          })}</ul>
          <input aria-label="Search companies" value={cq} onChange={(e) => setCq(e.target.value)} placeholder="Search companies" className="mt-1 rounded border px-2 py-1 text-sm" />
          <ul className="text-sm">{companies.data?.map((c) => (
            <li key={c.id}>{c.trade_name || c.legal_name} <button type="button" className="text-xs underline" onClick={() => run(() => must(supabase.from("article_companies").insert({ article_id: id, company_id: c.id })))}>Attach</button></li>
          ))}</ul>

          <h3 className="mt-3 font-semibold">People</h3>
          <ul className="text-sm">{bundle.people.map((p) => {
            const r = respFor("person_id", p.person_id);
            const responseType = RESPONSE_PERSON_TYPES.includes(p.people?.person_type ?? "");
            return (
              <li key={p.person_id} className="border-b py-1">
                {p.people?.full_name} <span className="text-xs">({p.people?.person_type})</span>
                {canMark && responseType && <label className="ml-3 text-xs"><input type="checkbox" checked={p.response_required} disabled={busy || (p.response_required && !!r)} onChange={(e) => mark("person", p.person_id, e.target.checked)} /> response required</label>}
                <button type="button" className="ml-3 text-xs underline disabled:opacity-50" disabled={busy || p.response_required || !!r}
                  onClick={() => run(() => must(supabase.from("article_people").delete().eq("article_id", id).eq("person_id", p.person_id)))}>Remove</button>
                {!p.people?.is_public && eligible.data && !eligible.data[p.person_id] && (
                  <p className="text-xs">Hint: this person is not yet public. Publishing this article will make them eligible for a public profile.</p>
                )}
                {r ? <ResponseRow id={id} r={r} run={run} busy={busy} role={role} enhanced={enhanced} /> : p.response_required && canMark && <RequestForm id={id} col="person_id" subjectId={p.person_id} run={run} busy={busy} />}
              </li>
            );
          })}</ul>
          <input aria-label="Search people" value={pq} onChange={(e) => setPq(e.target.value)} placeholder="Search people" className="mt-1 rounded border px-2 py-1 text-sm" />
          <ul className="text-sm">{people.data?.map((p) => (
            <li key={p.id}>{p.full_name} ({p.person_type}) <button type="button" className="text-xs underline" onClick={() => run(() => must(supabase.from("article_people").insert({ article_id: id, person_id: p.id })))}>Attach</button></li>
          ))}</ul>
        </>
      )}
      <h3 className="mt-3 font-semibold">Countries</h3>
      <ul className="text-sm">{bundle.countries.map((c) => (
        <li key={c.country_id}>{c.countries?.name_en} <button type="button" className="text-xs underline" onClick={() => run(() => must(supabase.from("article_countries").delete().eq("article_id", id).eq("country_id", c.country_id)))}>Remove</button></li>
      ))}</ul>
      <select aria-label="Add country" value="" onChange={(e) => e.target.value && run(() => must(supabase.from("article_countries").insert({ article_id: id, country_id: e.target.value })))} className="rounded border text-sm">
        <option value="">Add a country…</option>
        {countries.data?.filter((c) => !bundle.countries.some((x) => x.country_id === c.id)).map((c) => <option key={c.id} value={c.id}>{c.name_en}</option>)}
      </select>
      <h3 className="mt-3 font-semibold">Topics (closed list)</h3>
      <div className="flex flex-wrap gap-3 text-sm">{topics.data?.map((t) => {
        const on = bundle.topics.some((x) => x.topic_id === t.id);
        return (
          <label key={t.id}><input type="checkbox" checked={on} disabled={busy} onChange={() => run(() => on
            ? must(supabase.from("article_topics").delete().eq("article_id", id).eq("topic_id", t.id))
            : must(supabase.from("article_topics").insert({ article_id: id, topic_id: t.id })))} /> {t.name_en}{!t.is_public && " (not public)"}</label>
        );
      })}</div>
      <Err />
    </Box>
  );
}

function SignalsPanel({ id, bundle, hasPrimary }: { id: string; bundle: Bundle; hasPrimary: boolean }) {
  const { run, busy, Err } = useRun(id);
  const [roleSel, setRoleSel] = useState<string>("");
  const enhanced = bundle.article!.editorial_risk === "enhanced";
  const open = useQuery({ queryKey: ["open-signals"], queryFn: () => must(supabase.from("watch_signals").select("id,headline,url,status,requires_legal_review,watchlist_items(tier,label,is_competitor)").in("status", ["new", "triaged"]).order("observed_at", { ascending: false }).limit(50)) });
  const note = (tier: string) =>
    tier === "tier_e" ? "Tier E: remains a lead only. No source is created or attached."
    : tier === "tier_d" ? (enhanced ? "Tier D on an enhanced article: attribution or supporting only; needs an original tier A or B primary." : "Tier D on a routine article: attaches as primary or attribution with automatic public citation. The headline must be original. No higher-tier source is requested.")
    : "Tier A–C: creates or reuses the source and attaches it as primary when valid.";
  return (
    <Box title="Monitoring signals">
      {bundle.signals.length > 0 && <p className="text-sm">Originating signals: {bundle.signals.map((s) => `${s.headline}${s.requires_legal_review ? " (legal review)" : ""}`).join("; ")}</p>}
      <label className="block text-sm">Attach role (optional; default follows the database rules){" "}
        <select value={roleSel} onChange={(e) => setRoleSel(e.target.value)} className="rounded border">
          <option value="">default</option>
          {!hasPrimary && <option value="primary">primary</option>}
          {["attribution", "supporting"].map((r) => <option key={r}>{r}</option>)}
        </select>
      </label>
      <ul className="mt-2 text-sm">{open.data?.map((s) => {
        const w = s.watchlist_items as { tier: string; label: string; is_competitor: boolean } | null;
        return (
          <li key={s.id} className="border-b py-1">
            {s.headline} <Tier t={w?.tier ?? ""} /> <span className="text-xs">{w?.label}{w?.is_competitor ? " · competitor" : ""}</span>
            <p className="text-xs">{note(w?.tier ?? "")}</p>
            <button type="button" disabled={busy} className="text-xs underline" onClick={() => run(() => must(supabase.rpc("convert_signal_to_article", { p_signal_id: s.id, p_article_id: id, ...(roleSel ? { p_role: roleSel as SourceRole } : {}) })))}>Convert into this article</button>
          </li>
        );
      })}</ul>
      <p className="mt-1 text-xs text-muted-foreground">A signal converts once, only into an existing article; its watch item and check stay linked.</p>
      <Err />
    </Box>
  );
}

function TranslationPanel({ id, role, bundle }: { id: string; role: Role | null; bundle: Bundle }) {
  const a = bundle.article!;
  const nav = useNavigate();
  const { run, busy, Err } = useRun(id);
  const [side, setSide] = useState(false);
  const t = bundle.translations[0];
  const otherId = t ? (t.source_article_id === id ? t.target_article_id : t.source_article_id) : null;
  const other = useQuery({ queryKey: ["article-lite", otherId], enabled: !!otherId && side, queryFn: () => must(supabase.from("articles").select("id,title,dek,body_html,article_language").eq("id", otherId!).single()) });
  const langChoices = (["en", "es", "pt", "de", "fr"] as const).filter((l) => l !== a.article_language);
  const [targetLang, setTargetLang] = useState<"en" | "es" | "pt" | "de" | "fr">(langChoices[0] ?? "en");
  const glossary = useQuery({ queryKey: ["glossary", targetLang], enabled: side, queryFn: () => must(supabase.from("glossary_terms").select("id,term,definition_html").eq("term_language", targetLang).order("term").limit(100)) });
  const mayCreate = canPublish(role) || role === "translator";

  const create = () => run(async () => {
    const existing = await must(supabase.from("translations").select("id").or(`source_article_id.eq.${id},target_article_id.eq.${id}`));
    if (existing.length) throw new Error("A counterpart already exists; it will not be overwritten.");
    const n = await must(supabase.from("articles").insert({
      article_language: targetLang, title: a.title, slug: `${a.slug}-${targetLang}`, dek: a.dek, body_html: a.body_html,
      format: a.format, nature: a.nature, partner_type: a.partner_type, author_id: a.author_id, featured_image_id: a.featured_image_id,
    }).select("id").single());
    await must(supabase.from("translations").insert({ source_article_id: id, target_article_id: n.id }));
    for (const c of bundle.companies) await must(supabase.from("article_companies").insert({ article_id: n.id, company_id: c.company_id }));
    for (const p of bundle.people) await must(supabase.from("article_people").insert({ article_id: n.id, person_id: p.person_id }));
    for (const c of bundle.countries) await must(supabase.from("article_countries").insert({ article_id: n.id, country_id: c.country_id }));
    for (const x of bundle.topics) await must(supabase.from("article_topics").insert({ article_id: n.id, topic_id: x.topic_id }));
    for (const s of bundle.sources.filter((s) => s.role !== "primary")) await must(supabase.from("article_sources").insert({ article_id: n.id, source_id: s.source_id, role: s.role }));
    const p = bundle.sources.find((s) => s.role === "primary");
    if (p) await must((supabase.rpc as unknown as (n: string, a: object) => PromiseLike<{ data: unknown; error: unknown }>)("set_article_primary_source", { p_article_id: n.id, p_source_id: p.source_id }));
    await nav({ to: "/admin/articles/$id", params: { id: n.id } });
  });

  return (
    <Box title="Translation">
      {otherId ? (
        <>
          <p className="text-sm">Counterpart: <Link to="/admin/articles/$id" params={{ id: otherId }} className="underline">open the other language</Link></p>
          <button type="button" className="mt-2 rounded border px-3 py-1 text-sm" onClick={() => setSide(!side)}>{side ? "Hide" : "Show"} side by side</button>
          {side && other.data && (
            <div className="mt-3 grid gap-4 md:grid-cols-3">
              <div><h3 className="font-semibold">{a.article_language.toUpperCase()}</h3><p className="font-semibold">{a.title}</p><div dangerouslySetInnerHTML={{ __html: a.body_html }} /></div>
              <div><h3 className="font-semibold">{other.data.article_language.toUpperCase()}</h3><p className="font-semibold">{other.data.title}</p><div dangerouslySetInnerHTML={{ __html: other.data.body_html }} /></div>
              <div><h3 className="font-semibold">Glossary ({targetLang})</h3>
                <dl className="text-sm">{glossary.data?.map((g) => <div key={g.id}><dt className="font-semibold">{g.term}</dt><dd dangerouslySetInnerHTML={{ __html: g.definition_html }} /></div>)}</dl>
              </div>
            </div>
          )}
        </>
      ) : mayCreate ? (
        <div><select aria-label="Translation language" value={targetLang} onChange={(e) => setTargetLang(e.target.value as "en" | "es" | "pt" | "de" | "fr")} className="mr-2 rounded border px-1 text-sm">{langChoices.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}</select><button type="button" disabled={busy} className="rounded border px-3 py-1 text-sm" onClick={create}>Create {targetLang.toUpperCase()} translation draft (copies relationships)</button></div>
      ) : <p className="text-sm text-muted-foreground">No counterpart yet.</p>}
      <Err />
    </Box>
  );
}

function CorrectionsPanel({ id, role, bundle }: { id: string; role: Role | null; bundle: Bundle }) {
  const a = bundle.article!;
  const { run, busy, Err } = useRun(id);
  const [text, setText] = useState("");
  const live = a.state === "published" || a.state === "corrected";
  return (
    <Box title="Corrections (immutable history)">
      {bundle.corrections.length === 0 ? <p className="text-sm">No corrections.</p> : (
        <ol className="list-decimal pl-5 text-sm">{bundle.corrections.map((c) => <li key={c.id}>{new Date(c.corrected_at).toLocaleString()} — <strong>Public note:</strong> {c.correction_text}</li>)}</ol>
      )}
      {canPublish(role) && live && (
        <div className="mt-3">
          <label className="block text-sm">Public correction note (appears on the published article; cannot be edited or deleted)
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} className="block w-full rounded border px-2 py-1" />
          </label>
          <button type="button" disabled={busy || !text.trim()} className="mt-2 rounded border px-3 py-1 disabled:opacity-50" onClick={() => run(async () => {
            await must(supabase.from("article_corrections").insert({ article_id: id, correction_text: text.trim() } as never));
            if (a.state === "published") await must(supabase.from("articles").update({ state: "corrected" }).eq("id", id));
            setText("");
          })}>Add correction</button>
        </div>
      )}
      <Err />
    </Box>
  );
}
