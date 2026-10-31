import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { generateDraft } from "@/lib/engine/engine.functions";
import { supabase } from "@/integrations/supabase/client";
import { Constants } from "@/integrations/supabase/types";
import { Guard, roleIn } from "@/components/admin/access";
import { Empty, ErrorState, Loading } from "@/components/admin/states";
import { dbMessage, must, type SourceRole } from "@/lib/articles";
import type { Role } from "@/lib/admin-access";

const E = Constants.public.Enums;
export const Route = createFileRoute("/admin/signals")({
  component: () => <Guard section="signals" title="Signals inbox">{(role) => <Inbox role={role} />}</Guard>,
});
const PRI: Record<string, number> = { immediate: 0, elevated: 1, routine: 2 };

function tierPath(tier: string, competitor: boolean) {
  if (tier === "tier_e") return "Tier E: remains a lead. It is never attached as an article source.";
  if (tier === "tier_d" || competitor) return "Convertible into a routine article as primary or attribution with automatic public citation: the publication will be named and the headline must be original. On an enhanced article it may only be attribution or supporting.";
  return "Tier A–C: creates or reuses the source and attaches it as primary when valid.";
}

function Inbox({ role }: { role: Role }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<string>("open");
  const [err, setErr] = useState<string | null>(null);
  const canTriage = roleIn(role, ["admin", "editor", "reviewer"]);
  const q = useQuery({
    queryKey: ["signals", status],
    queryFn: () => {
      let s = supabase.from("watch_signals").select("*, watchlist_items(label,kind,tier,is_competitor,url), watch_checks(checked_at)").order("observed_at", { ascending: false }).limit(300);
      s = status === "open" ? s.in("status", ["new", "triaged"]) : s.eq("status", status as "new");
      return must(s);
    },
  });
  const articles = useQuery({ queryKey: ["convertible-articles"], enabled: canTriage, queryFn: () => must(supabase.from("articles").select("id,title,editorial_risk,state").in("state", ["draft", "pending_verification", "in_review"]).order("updated_at", { ascending: false }).limit(200)) });
  const upd = async (id: string, patch: Record<string, unknown>) => {
    setErr(null);
    const { error } = await supabase.from("watch_signals").update(patch as never).eq("id", id);
    if (error) setErr(dbMessage(error)); qc.invalidateQueries({ queryKey: ["signals"] });
  };
  const rows = [...(q.data ?? [])].sort((a, b) => (PRI[a.priority] ?? 3) - (PRI[b.priority] ?? 3));
  return (
    <div>
      <label className="text-sm">Show <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded border"><option value="open">open (new + triaged)</option>{E.signal_status.map((s) => <option key={s}>{s}</option>)}</select></label>
      {err && <p role="alert" className="mt-2 text-sm text-destructive">{err}</p>}
      {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : !rows.length ? <Empty>No signals.</Empty> : (
        <ul className="mt-3 space-y-3">{rows.map((s) => {
          const w = s.watchlist_items as { label: string; kind: string; tier: string; is_competitor: boolean; url: string } | null;
          return (
            <li key={s.id} className={`rounded border p-3 ${s.priority === "immediate" ? "border-destructive" : ""}`}>
              <p className="font-semibold">{s.priority === "immediate" && "📌 "}{s.headline} <span className="text-xs font-normal">[{s.priority}] [{s.status}]</span>
                {s.requires_legal_review && <strong className="ml-2 rounded border border-destructive px-1 text-xs text-destructive">Legal review</strong>}</p>
              <p className="text-xs">Origin: {w?.label} ({w?.kind}, {w?.tier}{w?.is_competitor ? ", competitor" : ""}) · check {s.watch_checks ? new Date((s.watch_checks as { checked_at: string }).checked_at).toLocaleString() : ""} · observed {new Date(s.observed_at).toLocaleString()}</p>
              {s.url && <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-xs underline">{s.url}</a>}
              {s.summary && <p className="text-sm">{s.summary}</p>}
              {s.relevance_score != null && <p className="text-xs">Relevance {s.relevance_score}/100 · via {s.ingest_channel}{(() => { const e = s.entity_suggestions as { companies?: { name: string; why: string }[]; countries?: { name: string }[] }; const c = e?.companies?.map((x) => `${x.name} (${x.why})`).join(", "); const k = e?.countries?.map((x) => x.name).join(", "); return (c ? ` · suggested companies: ${c}` : "") + (k ? ` · suggested countries: ${k}` : ""); })()}</p>}
              {s.immediate_reason && <p className="text-sm">Immediate: {s.immediate_reason}</p>}
              <p className="mt-1 text-xs">{tierPath(w?.tier ?? "", !!w?.is_competitor)}</p>
              {s.discard_reason && <p className="text-xs">Discarded: {s.discard_reason}</p>}
              {canTriage && (s.status === "new" || s.status === "triaged") && (
                <SignalActions s={s} upd={upd} articles={articles.data ?? []} onErr={setErr} tier={w?.tier ?? ""} />
              )}
            </li>
          );
        })}</ul>
      )}
    </div>
  );
}

function SignalActions({ s, upd, articles, onErr, tier }: {
  s: { id: string; assigned_desk: string | null; follow_up_at: string | null; priority: string; status: string };
  upd: (id: string, p: Record<string, unknown>) => Promise<void>; articles: { id: string; title: string; editorial_risk: string }[];
  onErr: (e: string | null) => void; tier: string;
}) {
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [art, setArt] = useState("");
  const [role, setRole] = useState("");
  const risk = articles.find((a) => a.id === art)?.editorial_risk;
  const roles = tier === "tier_d" ? (risk === "enhanced" ? ["attribution", "supporting"] : ["primary", "attribution"]) : ["primary", "attribution", "supporting"];
  return (
    <div className="mt-2 flex flex-wrap items-end gap-3 text-xs">
      <label>Desk <select value={s.assigned_desk ?? ""} onChange={(e) => upd(s.id, { assigned_desk: e.target.value || null })} className="rounded border"><option value="">—</option>{E.editorial_desk.map((d) => <option key={d}>{d}</option>)}</select></label>
      <label>Priority <select value={s.priority} onChange={(e) => upd(s.id, { priority: e.target.value })} className="rounded border">{E.signal_priority.map((d) => <option key={d}>{d}</option>)}</select></label>
      <label>Follow up <input type="datetime-local" defaultValue={s.follow_up_at?.slice(0, 16) ?? ""} onBlur={(e) => upd(s.id, { follow_up_at: e.target.value ? new Date(e.target.value).toISOString() : null })} className="rounded border" /></label>
      {s.status === "new" && <button type="button" className="rounded border px-2" onClick={() => upd(s.id, { status: "triaged" })}>Mark triaged</button>}
      <span>
        <input aria-label="Discard reason" placeholder="Discard reason" value={reason} onChange={(e) => setReason(e.target.value)} className="rounded border" />
        <button type="button" disabled={!reason.trim()} className="ml-1 rounded border px-2 disabled:opacity-50" onClick={() => upd(s.id, { status: "discarded", discard_reason: reason.trim() })}>Discard</button>
      </span>
      <span>
        <select aria-label="Article to convert into" value={art} onChange={(e) => setArt(e.target.value)} className="rounded border"><option value="">Convert into article…</option>{articles.map((a) => <option key={a.id} value={a.id}>{a.title} ({a.editorial_risk})</option>)}</select>
        {tier !== "tier_e" && <select aria-label="Source role" value={role} onChange={(e) => setRole(e.target.value)} className="ml-1 rounded border"><option value="">default role</option>{roles.map((r) => <option key={r}>{r}</option>)}</select>}
        <button type="button" disabled={!art} className="ml-1 rounded border px-2 disabled:opacity-50" onClick={async () => {
          onErr(null);
          const { error } = await supabase.rpc("convert_signal_to_article", { p_signal_id: s.id, p_article_id: art, ...(role ? { p_role: role as SourceRole } : {}) });
          if (error) onErr(dbMessage(error)); qc.invalidateQueries({ queryKey: ["signals"] });
        }}>Convert</button>
      </span>
      {tier !== "tier_e" && <DraftButton signalId={s.id} onErr={onErr} />}
    </div>
  );
}

function DraftButton({ signalId, onErr }: { signalId: string; onErr: (e: string | null) => void }) {
  const gen = useServerFn(generateDraft);
  const qc = useQueryClient();
  const authors = useQuery({ queryKey: ["draft-authors"], queryFn: () => must(supabase.from("authors").select("id,display_name").eq("active", true).order("display_name")) });
  const [author, setAuthor] = useState(""); const [lang, setLang] = useState<"en" | "es" | "pt">("en");
  const [busy, setBusy] = useState(false); const [done, setDone] = useState<string | null>(null);
  return (
    <span className="flex items-end gap-1">
      <select aria-label="Draft author" value={author} onChange={(e) => setAuthor(e.target.value)} className="rounded border"><option value="">Author…</option>{(authors.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.display_name}</option>)}</select>
      <select aria-label="Draft language" value={lang} onChange={(e) => setLang(e.target.value as "en" | "es" | "pt")} className="rounded border"><option value="en">en</option><option value="es">es</option><option value="pt">pt</option></select>
      <button type="button" disabled={!author || busy} className="rounded border px-2 disabled:opacity-50" onClick={async () => {
        onErr(null); setBusy(true);
        try { const r = await gen({ data: { signalId, authorId: author, language: lang } }); setDone(r.articleId); if (r.removedParagraphs) onErr(`Draft created. ${r.removedParagraphs} paragraph(s) moved to "To verify" because they were not supported by the source.`); }
        catch (e) { onErr((e as Error).message); }
        setBusy(false); qc.invalidateQueries({ queryKey: ["signals"] });
      }}>{busy ? "Generating…" : "Generate RSS rules draft"}</button>
      {done && <a className="underline" href={`/admin/review?article=${done}`}>Open in editorial review</a>}
      {!authors.data?.length && !authors.isLoading && <span>No active author yet.</span>}
    </span>
  );
}
