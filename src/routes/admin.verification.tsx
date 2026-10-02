import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Guard } from "@/components/admin/access";
import { ErrorState, Loading } from "@/components/admin/states";
import { must } from "@/lib/articles";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const Route = createFileRoute("/admin/verification")({
  component: () => <Guard section="verification" title="Company Verification">{() => <Center />}</Guard>,
});

const STATE: Record<string, string> = { A: "A — Verified", B: "B — Needs research", C: "C — Manual editorial review" };
const d = (v: string | null) => (v ? new Date(v).toISOString().slice(0, 10) : "—");

function next(r: any): string {
  if (!r.outcome) return "Not processed yet";
  if (r.outcome === "A") return r.is_public ? "Done" : r.publication_eligible ? "Eligible — decide publication" : "Fix remaining blockers";
  if (r.outcome === "B") return r.retry_after && new Date(r.retry_after) > new Date() ? `Retry after ${d(r.retry_after)}` : "Retry allowed / research";
  return "Editor decision";
}

function Center() {
  const [f, setF] = useState<Record<string, string>>({ state: "actionable" });
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const set = (k: string, v: string) => { setF({ ...f, [k]: v }); setPage(1); };
  const q = useQuery({
    queryKey: ["verif-queue", f, page],
    queryFn: () => must(supabase.rpc("admin_verification_queue" as never, {
      p_state: f["state"] || "all", p_visibility: f["vis"] || null, p_priority: f["prio"] || null, p_blocker: f["blocker"] || null,
      p_retry: f["retry"] || null, p_run: f["run"] || null, p_q: f["q"]?.trim() || null, p_page: page, p_sub: f["sub"] || null,
    } as never)) as Promise<any>,
  });
  const s = q.data?.summary;
  const sch = useQuery({ queryKey: ["verif-sched"], queryFn: () => must(supabase.from("company_verification_scheduler" as never).select("paused").eq("id", 1).single()) as Promise<any> });
  const runs = useQuery({ queryKey: ["verif-runs"], queryFn: () => must(supabase.from("company_verification_runs" as never).select("*").order("started_at", { ascending: false }).limit(10)) as Promise<any[]> });
  const toggle = async () => { await must(supabase.from("company_verification_scheduler" as never).update({ paused: !sch.data?.paused, updated_at: new Date().toISOString() } as never).eq("id", 1)); sch.refetch(); };
  const sel = (k: string, opts: [string, string][], all = "All") => (
    <select className="rounded border px-2 py-1" value={f[k] ?? ""} onChange={(e) => set(k, e.target.value)}>
      <option value="">{all}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
  return (
    <div className="text-sm">
      {sch.data && (
        <div className="mb-3 flex items-center gap-3 rounded border p-2">
          <span>Automated verification (twice daily, verify-only, max 25): <strong>{sch.data.paused ? "PAUSED" : "RUNNING"}</strong></span>
          <button className="rounded border px-2 py-1" onClick={toggle}>{sch.data.paused ? "Resume automated verification" : "Pause automated verification"}</button>
        </div>
      )}
      {!!runs.data?.length && (
        <details className="mb-3 rounded border p-2"><summary className="cursor-pointer">Recent runs ({runs.data.length})</summary>
          <table className="mt-2 text-left text-xs"><thead><tr>{["Run", "Trigger", "Start", "End", "Considered", "Processed", "Website visits", "A", "B", "C", "Skipped", "Errors", "Eligible"].map((h) => <th key={h} className="p-1">{h}</th>)}</tr></thead>
            <tbody>{runs.data.map((r: any) => <tr key={r.run_id} className="border-t">{[r.run_id, r.trigger, r.started_at?.slice(0, 16), r.ended_at?.slice(0, 16) ?? (r.error ? "failed" : "running"), r.counts.considered, r.counts.processed, r.counts.website_requests, r.counts.A, r.counts.B, r.counts.C, r.counts.skipped, r.counts.errors, r.counts.eligible].map((v, i) => <td key={i} className="p-1">{v ?? "—"}</td>)}</tr>)}</tbody>
          </table>
        </details>
      )}
      {s && (
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-9">
          {[["Total", s.total], ["Public", s.public], ["Hidden", s.hidden], ["A — Verified", s.a], ["B — Needs research", s.b], ["C — Manual review", s.c], ["Not processed", s.none], ["Retry waiting", s.retry_waiting], ["Eligible, hidden", s.eligible_hidden]].map(([l, v]) => (
            <div key={l} className="rounded border p-2"><div className="text-xs text-muted-foreground">{l}</div><div className="text-lg font-semibold">{v}</div></div>
          ))}
        </div>
      )}
      <div className="mb-3 flex flex-wrap gap-2">
        <select className="rounded border px-2 py-1" value={f["state"]} onChange={(e) => set("state", e.target.value)}>
          <option value="actionable">Actionable (B, C, verified hidden)</option><option value="eligible_hidden">Verified + eligible + hidden</option>
          <option value="A">A — Verified</option><option value="B">B — Needs research</option><option value="C">C — Manual review</option>
          <option value="none">Not processed</option><option value="all">All</option>
        </select>
        {sel("vis", [["public", "Public"], ["hidden", "Hidden"]], "Any visibility")}
        {sel("prio", (s?.priorities ?? []).map((p: string) => [p, p]), "Any priority")}
        {sel("blocker", [["HOLD_PUBLICATION", "Hold publication"], ["EDITOR_REVIEW_REQUIRED", "Editor review required"]], "Any blocker")}
        {sel("retry", [["waiting", "Retry waiting"], ["ready", "Retry allowed"]], "Any retry")}
        {sel("run", (s?.runs ?? []).map((r: string) => [r, r]), "Any run")}
        {sel("sub", ["C_SALES_MODEL_REVIEW", "C_IDENTITY_LEGAL_NAME_REVIEW", "C_OPERATING_STATUS_REVIEW", "C_HISTORICAL_REVIEW", "C_ACQUIRED_MERGED_REVIEW", "C_CLOSED_INACTIVE_REVIEW", "C_WATCH_SUSPENDED", "C_EDITORIAL_REVIEW", "C_HOLD_PUBLICATION", "C_OTHER_REVIEW"].map((v) => [v, `${v} (${s?.c_sub?.[v] ?? 0})`]), "Any C reason")}
        <input className="rounded border px-2 py-1" placeholder="Search name or master ID" value={f["q"] ?? ""} onChange={(e) => set("q", e.target.value)} />
      </div>
      {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b text-xs text-muted-foreground"><tr>
                {["Company", "Master ID", "Priority", "Visibility", "State", "Original blocker", "Reason", "Official website", "Last checked", "Retry after", "Run", "Eligible", "Next action"].map((h) => <th key={h} className="p-1">{h}</th>)}
              </tr></thead>
              <tbody>
                {q.data.rows.map((r: any) => (
                  <Fragment key={r.id}>
                    <tr key={r.id} className="cursor-pointer border-b hover:bg-muted" onClick={() => setOpen(open === r.id ? null : r.id)}>
                      <td className="p-1 font-medium">{r.name}</td><td className="p-1">{r.master_id ?? "—"}</td><td className="p-1">{r.priority ?? "—"}</td>
                      <td className="p-1">{r.is_public ? "Public" : "Hidden"}</td><td className="p-1">{r.outcome ? STATE[r.outcome] : "Not processed"}</td>
                      <td className="p-1">{r.blocker ?? "—"}</td><td className="p-1">{r.c_subreason ? `${r.c_subreason} (${r.reason_code})` : r.reason_code ?? "—"}</td>
                      <td className="max-w-48 truncate p-1">{r.website ?? "—"}</td><td className="p-1">{d(r.checked_at)}</td><td className="p-1">{d(r.retry_after)}</td>
                      <td className="p-1">{r.run_id ?? "—"}</td><td className="p-1">{r.outcome ? (r.publication_eligible ? "Yes" : "No") : "—"}</td><td className="p-1">{next(r)}</td>
                    </tr>
                    {open === r.id && <tr key={`${r.id}-d`}><td colSpan={13} className="bg-muted/40 p-3"><Detail id={r.id} /></td></tr>}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button className="rounded border px-2" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} of {Math.max(1, Math.ceil(q.data.total / 50))} · {q.data.total} companies</span>
            <button className="rounded border px-2" disabled={page * 50 >= q.data.total} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </>
      )}
    </div>
  );
}

function Detail({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ["verif-detail", id],
    queryFn: async () => {
      const [h, al, ir, dom] = await Promise.all([
        must(supabase.from("company_verification_attempts" as never).select("*").eq("company_id", id).order("checked_at", { ascending: false })),
        must(supabase.from("company_aliases").select("alias_name").eq("company_id", id)),
        must(supabase.from("company_import_records" as never).select("publication_eligibility,needs_review").eq("company_id", id)),
        must(supabase.from("company_domains").select("normalized_domain,status").eq("company_id", id)),
      ]);
      return { h, al, ir, dom } as any;
    },
  });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const { h, al, ir, dom } = q.data;
  return (
    <div className="space-y-2">
      <p><strong>Aliases:</strong> {al.map((a: any) => a.alias_name).join(", ") || "none"}</p>
      <p><strong>Import/review flags:</strong> {ir.map((r: any) => `${r.publication_eligibility ?? "—"}${r.needs_review ? " · needs review" : ""}`).join("; ") || "none"}</p>
      <p><strong>Web addresses:</strong> {dom.map((x: any) => `${x.normalized_domain} (${x.status})`).join(", ") || "none"}</p>
      <p className="font-semibold">Verification history (read-only, newest first)</p>
      {h.length === 0 && <p>No attempts yet.</p>}
      {h.map((a: any) => (
        <div key={a.id} className="rounded border p-2">
          <p><strong>{a.actor_type === "automated" ? "AUTOMATED SYSTEM VERIFICATION" : "HUMAN REVIEW"}</strong> · {STATE[a.outcome]} · {a.reason_code} · {new Date(a.checked_at).toISOString().replace("T", " ").slice(0, 16)} UTC · run {a.run_id}</p>
          <p>Attempted: {a.requested_url ?? "—"} → Final: {a.final_url ?? "—"}</p>
          <p>Evidence: {a.matched_signal ?? "—"}{a.page_title ? ` · page title "${a.page_title}"` : ""}{a.proof_source_id ? " · official source linked" : ""}</p>
          <p>Publishing check: {a.publication_eligible ? "passed" : `not passed${a.publication_blockers?.length ? ` (${a.publication_blockers.join(", ")})` : ""}`} · Retry after: {d(a.retry_after)}</p>
        </div>
      ))}
    </div>
  );
}
