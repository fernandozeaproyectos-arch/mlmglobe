import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Crud } from "./Crud";
import { Empty, ErrorState, Loading } from "./states";
import { secSuggestCiks, secSyncNow, setCompanyCik } from "@/lib/rankings/rankings.functions";
import { fmtGrowth, fmtMoney } from "@/lib/rankings/text";

/* eslint-disable @typescript-eslint/no-explicit-any */
const sb = supabase as any;
const Q = ["A", "B", "C", "D", "E"] as const;
const company = { type: "fk" as const, fk: { table: "companies", label: "legal_name" } };

export function GlobalRevenueAdmin({ canPublish }: { canPublish: boolean }) {
  const qc = useQueryClient();
  const [year, setYear] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const q = useQuery({ queryKey: ["gr-preview"], queryFn: async () => { const r = await sb.from("global_revenue_preview").select("*").order("fiscal_year", { ascending: false }).order("preview_rank"); if (r.error) throw r.error; return r.data as any[]; } });
  const snaps = useQuery({ queryKey: ["gr-snaps"], queryFn: async () => { const r = await sb.from("ranking_snapshots").select("publication_id,period_label,published_at").order("published_at", { ascending: false }).limit(500); if (r.error) throw r.error; return r.data as any[]; } });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const years = [...new Set((q.data ?? []).map((r) => r.fiscal_year))];
  const y = year ?? years[0];
  const rows = (q.data ?? []).filter((r) => r.fiscal_year === y);
  const pubs = [...new Map((snaps.data ?? []).map((s) => [s.publication_id, s])).values()];
  async function publish() {
    if (!confirm(`Publish Global Revenue FY${y}? This creates a permanent snapshot.`)) return;
    const { error } = await sb.rpc("publish_global_revenue", { p_fiscal_year: y });
    setMsg(error ? error.message : `Published FY${y}.`); qc.invalidateQueries({ queryKey: ["gr-snaps"] });
  }
  return (
    <div>
      <p className="mb-2 text-sm text-muted-foreground">Preview only. Ranks are calculated from data and cannot be edited. Publishing writes permanent snapshots.</p>
      {!years.length ? <Empty>No financial data yet. Add rows in Financials or sync SEC filers.</Empty> : (
        <>
          <div className="mb-3 flex gap-2">{years.map((v) => <button key={v} type="button" className={`rounded border px-2 text-sm ${v === y ? "font-bold" : ""}`} onClick={() => setYear(v)}>FY{v}</button>)}
            {canPublish && <button type="button" className="rounded border px-2 text-sm font-semibold" disabled={!rows.some((r) => r.eligible)} onClick={publish}>Publish FY{y}</button>}</div>
          {msg && <p className="mb-2 text-sm">{msg}</p>}
          <table className="w-full text-sm"><thead><tr className="border-b text-left"><th>Rank</th><th>Company</th><th>USD</th><th>Reported</th><th>Growth</th><th>Quality</th><th>Review</th><th>Eligible / reasons</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id} className="border-b"><td>{r.preview_rank ?? "—"}</td><td>{r.legal_name}</td><td>{fmtMoney(r.revenue_usd)}</td><td>{fmtMoney(r.revenue_reported, r.currency_reported ?? "")}</td><td>{fmtGrowth(r.growth_pct)} <span className="text-xs">({r.growth_status})</span></td><td>{r.source_quality}</td><td>{r.review_status}</td><td>{r.eligible ? "yes" : r.ineligible_reasons.join(", ")}</td></tr>)}</tbody></table>
        </>
      )}
      <h3 className="mt-6 font-semibold">Publications</h3>
      {!pubs.length ? <Empty>None yet.</Empty> : <ul className="text-sm">{pubs.map((p) => <li key={p.publication_id}>{p.period_label} · {new Date(p.published_at).toLocaleString()}</li>)}</ul>}
    </div>
  );
}

export function FinancialsAdmin() {
  return <Crud table="company_financials" title="Company financials (one row per fiscal year)" orderBy="fiscal_year" ascending={false} canWrite
    defaults={{ source_quality: "B", review_status: "pending", reporting_basis: "consolidated", is_current: true }}
    note="Never enter 0 for unknown. Non-USD rows need a USD value with fiscal-period average FX rate and its source. D/E sources cannot be approved. SEC rows are written by the sync; correct them by adding a note and changing review status."
    fields={[
      { key: "company_id", ...company, required: true }, { key: "fiscal_year", type: "number", required: true },
      { key: "fiscal_year_start", type: "date", list: false }, { key: "fiscal_year_end", type: "date", required: true },
      { key: "revenue_reported", type: "number" }, { key: "currency_reported", type: "text", help: "ISO code, e.g. USD" },
      { key: "revenue_usd", type: "number" }, { key: "fx_method", type: "enum", options: ["not_needed", "fiscal_period_average", "other_documented"], list: false },
      { key: "fx_rate", type: "number", list: false }, { key: "fx_source", type: "text", list: false },
      { key: "source_id", type: "fk", fk: { table: "sources", label: "url" }, list: false }, { key: "source_url", type: "text", list: false },
      { key: "source_quality", type: "enum", options: Q, required: true },
      { key: "review_status", type: "enum", options: ["pending", "approved", "needs_review", "rejected"], required: true },
      { key: "review_reason", type: "text" }, { key: "reporting_basis", type: "text", list: false }, { key: "is_current", type: "bool", list: false },
      { key: "origin", type: "text", readOnly: true }, { key: "form_type", type: "text", readOnly: true }, { key: "accession_number", type: "text", readOnly: true, list: false },
      { key: "xbrl_concept", type: "text", readOnly: true, list: false }, { key: "notes", type: "textarea", list: false },
    ]} />;
}

export function SecAdmin() {
  const qc = useQueryClient();
  const sync = useServerFn(secSyncNow); const suggest = useServerFn(secSuggestCiks); const setCik = useServerFn(setCompanyCik);
  const [msg, setMsg] = useState(""); const [sugg, setSugg] = useState<any[]>([]); const [busy, setBusy] = useState(false);
  const comps = useQuery({ queryKey: ["sec-companies"], queryFn: async () => { const r = await sb.from("companies").select("id,legal_name,sec_cik").order("legal_name"); if (r.error) throw r.error; return r.data as any[]; } });
  const fin = useQuery({ queryKey: ["sec-fin"], queryFn: async () => { const r = await sb.from("global_revenue_preview").select("company_id,fiscal_year,revenue_reported,currency_reported,growth_pct,review_status,review_reason,form_type,filing_date").eq("origin", "sec_edgar").order("fiscal_year", { ascending: false }); if (r.error) throw r.error; return r.data as any[]; } });
  const runs = useQuery({ queryKey: ["sec-runs"], queryFn: async () => { const r = await sb.from("sec_sync_runs").select("*").order("started_at", { ascending: false }).limit(100); if (r.error) throw r.error; return r.data as any[]; } });
  const refresh = () => ["sec-companies", "sec-fin", "sec-runs", "gr-preview"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const act = async (f: () => Promise<any>) => { setBusy(true); try { const r = await f(); setMsg(JSON.stringify(r).slice(0, 400)); return r; } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); refresh(); } };
  if (comps.isLoading) return <Loading />;
  if (comps.error) return <ErrorState error={comps.error} />;
  return (
    <div>
      <p className="mb-2 text-sm text-muted-foreground">Only companies with a confirmed CIK are synced (daily, from the existing hourly job). Annual forms only; ambiguous revenue goes to needs_review.</p>
      <div className="mb-3 flex gap-2">
        <button type="button" disabled={busy} className="rounded border px-2 text-sm" onClick={() => act(async () => { const r = await suggest(); setSugg(r.suggestions ?? []); return r.error ? r : { suggestions: r.suggestions?.length ?? 0 }; })}>Suggest CIKs from SEC list</button>
        <button type="button" disabled={busy} className="rounded border px-2 text-sm" onClick={() => act(() => sync({ data: {} }))}>Sync all now</button>
      </div>
      {msg && <p className="mb-2 break-all text-xs">{msg}</p>}
      <table className="w-full text-sm"><thead><tr className="border-b text-left"><th>Company</th><th>CIK</th><th>Suggestion</th><th>Latest FY</th><th>Latest</th><th>Previous</th><th>Growth</th><th>Status</th><th>Last sync</th><th /></tr></thead>
        <tbody>{comps.data!.map((c) => {
          const f = (fin.data ?? []).filter((x) => x.company_id === c.id); const run = (runs.data ?? []).find((r) => r.company_id === c.id); const s = sugg.find((x) => x.company_id === c.id);
          return (
            <tr key={c.id} className="border-b align-top">
              <td>{c.legal_name}</td>
              <td><input aria-label={`CIK for ${c.legal_name}`} defaultValue={c.sec_cik ?? ""} className="w-28 rounded border px-1" onBlur={(e) => { const v = e.target.value.trim() || null; if (v !== c.sec_cik) act(() => setCik({ data: { companyId: c.id, cik: v } })); }} /></td>
              <td>{s ? <button type="button" className="text-xs underline" title={s.sec_title} onClick={() => act(() => setCik({ data: { companyId: c.id, cik: s.cik } }))}>Confirm {s.cik} ({s.ticker})</button> : null}</td>
              <td>{f[0]?.fiscal_year ?? "—"}</td><td>{f[0] ? fmtMoney(f[0].revenue_reported, f[0].currency_reported) : "—"}</td><td>{f[1] ? fmtMoney(f[1].revenue_reported, f[1].currency_reported) : "—"}</td>
              <td>{fmtGrowth(f[0]?.growth_pct)}</td><td>{f.some((x) => x.review_status === "needs_review") ? `needs_review (${f.find((x) => x.review_status === "needs_review").review_reason})` : f.length ? "ok" : "—"}</td>
              <td className="text-xs">{run ? `${new Date(run.started_at).toLocaleString()} · ${run.status}${run.message ? ` · ${run.message}` : ""}` : "—"}</td>
              <td>{c.sec_cik && <button type="button" disabled={busy} className="text-xs underline" onClick={() => act(() => sync({ data: { companyId: c.id } }))}>Sync</button>}</td>
            </tr>
          );
        })}</tbody></table>
    </div>
  );
}

export function AccountsAdmin() {
  return <Crud table="company_official_accounts" title="Official accounts" orderBy="created_at" ascending={false} canWrite defaults={{ verification_status: "unverified" }}
    note="Only accounts confirmed as official (linked from the company website). Set verified only after checking."
    fields={[{ key: "company_id", ...company, required: true }, { key: "platform", type: "enum", options: ["youtube", "instagram", "facebook", "tiktok", "linkedin", "website"], required: true }, { key: "handle_or_url", type: "text", required: true }, { key: "verification_status", type: "enum", options: ["unverified", "verified", "rejected"] }, { key: "verified_at", type: "datetime" }]} />;
}

export function MetricHistoryAdmin() {
  const [tab, setTab] = useState<"social" | "search" | "digital">("social");
  const n = "Manual captures only; history starts on the capture date. Never backfill or estimate. Records cannot be edited or deleted.";
  return (
    <div>
      <div className="mb-3 flex gap-1">{(["social", "search", "digital"] as const).map((t) => <button key={t} type="button" className={`rounded border px-2 text-sm ${tab === t ? "font-bold" : ""}`} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab === "social" && <Crud table="social_metrics_snapshots" title="Social snapshots (weekly target)" orderBy="captured_at" ascending={false} canWrite insertOnly note={n} defaults={{ collection_method: "manual" }}
        fields={[{ key: "account_id", type: "fk", fk: { table: "company_official_accounts", label: "handle_or_url" }, required: true }, { key: "followers", type: "number" }, { key: "subscribers", type: "number" }, { key: "total_views", type: "number" }, { key: "captured_at", type: "datetime" }, { key: "source", type: "text", required: true }]} />}
      {tab === "search" && <Crud table="search_interest_snapshots" title="Search interest snapshots (weekly target)" orderBy="captured_at" ascending={false} canWrite insertOnly note={n} defaults={{ collection_method: "manual", region: "worldwide" }}
        fields={[{ key: "company_id", ...company, required: true }, { key: "query", type: "text", required: true }, { key: "region", type: "text" }, { key: "raw_index", type: "number" }, { key: "period", type: "text", required: true }, { key: "source", type: "text", required: true }]} />}
      {tab === "digital" && <Crud table="digital_metrics_snapshots" title="Website visits snapshots (monthly target)" orderBy="captured_at" ascending={false} canWrite insertOnly note={n} defaults={{ collection_method: "manual" }}
        fields={[{ key: "company_id", ...company, required: true }, { key: "period_start", type: "date", required: true }, { key: "period_end", type: "date", required: true }, { key: "visits", type: "number" }, { key: "source", type: "text", required: true }]} />}
    </div>
  );
}

export function CorrectionRequestsAdmin() {
  return <Crud table="correction_requests" title="Correction requests" orderBy="request_date" ascending={false} canWrite
    note="Approving a request does not change data. Apply any change yourself in Financials after checking the evidence."
    fields={[{ key: "company_id", ...company, readOnly: true }, { key: "field", type: "text", readOnly: true }, { key: "old_value", type: "text", readOnly: true, list: false }, { key: "proposed_value", type: "text", readOnly: true }, { key: "evidence_url", type: "text", readOnly: true, list: false }, { key: "requester_name", type: "text", readOnly: true }, { key: "requester_email", type: "text", readOnly: true, list: false }, { key: "request_date", type: "datetime", readOnly: true }, { key: "status", type: "enum", options: ["pending", "approved", "rejected"] }, { key: "decision_note", type: "textarea" }, { key: "reviewed_at", type: "datetime" }]} />;
}
