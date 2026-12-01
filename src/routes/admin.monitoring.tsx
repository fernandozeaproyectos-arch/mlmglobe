import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Guard, roleIn } from "@/components/admin/access";
import { Empty, ErrorState, Loading } from "@/components/admin/states";
import { must } from "@/lib/articles";
import { resetSourceFailures, runMonitorNow, newsroomStatus, runNewsroomNow } from "@/lib/engine/engine.functions";
import type { Role } from "@/lib/admin-access";

export const Route = createFileRoute("/admin/monitoring")({
  head: () => ({ meta: [{ title: "Monitoring — MLM Globe admin" }, { name: "robots", content: "noindex" }] }),
  component: () => <Guard section="monitoring" title="Monitoring">{(role) => <Dashboard role={role} />}</Guard>,
});

function Dashboard({ role }: { role: Role }) {
  const qc = useQueryClient();
  const run = useServerFn(runMonitorNow);
  const runNewsroom = useServerFn(runNewsroomNow);
  const reset = useServerFn(resetSourceFailures);
  const readStatus = useServerFn(newsroomStatus);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const canRun = roleIn(role, ["admin", "editor"]);
  const continuity = useQuery({ queryKey: ["newsroom-continuity"], queryFn: () => readStatus(), enabled: canRun, refetchInterval: 60000 });
  const src = useQuery({ queryKey: ["mon-sources"], queryFn: () => must(supabase.from("watchlist_items").select("id,label,status,cadence,requires_subscription,requires_credentials,verification_status,blocks_automation,last_checked_at,last_success_at,last_error,items_detected,consecutive_failures,next_due_at").order("label")) });
  const runs = useQuery({ queryKey: ["mon-runs"], queryFn: () => must(supabase.from("monitoring_runs").select("*, watchlist_items(label)").order("started_at", { ascending: false }).limit(50)) });
  const go = async (id?: string) => {
    setBusy(id ?? "batch"); setMsg(null);
    try { const r = await run({ data: { itemId: id } }); setMsg(JSON.stringify(r)); }
    catch (e) { setMsg((e as Error).message); }
    setBusy(null); qc.invalidateQueries({ queryKey: ["mon-sources"] }); qc.invalidateQueries({ queryKey: ["mon-runs"] });
  };
  const retryNewsroom = async () => {
    setBusy("newsroom");
    setMsg(null);
    try {
      const result = await runNewsroom();
      if ("skipped" in result) {
        setMsg(result.skipped ?? "The newsroom cycle was skipped.");
      } else {
        const summary = newsroomSummary(result);
        setMsg([summary.count, ...summary.errors].join(" "));
      }
    } catch (error) {
      setMsg((error as Error).message);
    } finally {
      setBusy(null);
      for (const key of ["newsroom-continuity", "mon-sources", "mon-runs"]) {
        void qc.invalidateQueries({ queryKey: [key] });
      }
    }
  };
  const rows = src.data ?? [];
  const eligible = rows.filter((s) => s.status === "active" && s.verification_status === "verified" && !s.requires_subscription && !s.requires_credentials && !s.blocks_automation && s.consecutive_failures < 3 && s.cadence !== "ad_hoc");
  const lastAttempt = continuity.data?.lastAttempt;
  const lastResult = newsroomSummary(lastAttempt?.details);
  return (
    <div className="space-y-6">
      {canRun && <section className="rounded border p-3 text-sm" aria-label="Newsroom continuity">
        <h2 className="font-semibold">Publicación continua · cada 30 minutos · sin fecha de finalización</h2>
        {continuity.isLoading ? <Loading /> : continuity.error ? <ErrorState error={continuity.error} /> : <>
          <p>Último ciclo completado: {continuity.data?.lastCycle ? new Date(continuity.data.lastCycle).toLocaleString() : "sin registro"}</p>
          <p>Última noticia en inglés: {continuity.data?.lastPublication ? new Date(continuity.data.lastPublication).toLocaleString() : "sin registro"}</p>
          {(continuity.data?.warnings ?? []).map((warning) => <p key={warning} role="alert" className="text-destructive">{warning}</p>)}
          {lastAttempt && <>
            <p>Last attempt: {new Date(lastAttempt.occurred_at).toLocaleString()} · {lastAttempt.event_type === "NEWS_CYCLE_FAILED" ? "Failed" : "Completed"}</p>
            <p>{lastResult.count}</p>
            {lastResult.errors.map((error) => <p key={error} className="text-destructive">{error}</p>)}
          </>}
        </>}
        <button type="button" className="mt-2 rounded border px-3 py-1" disabled={!!busy} onClick={retryNewsroom}>
          {busy === "newsroom" ? "Running newsroom…" : lastAttempt?.event_type === "NEWS_CYCLE_FAILED" ? "Retry newsroom cycle" : "Run newsroom cycle"}
        </button>
      </section>}
      <p className="text-sm">{rows.length} sources · {eligible.length} eligible for automatic checks every 30 minutes (by each source's frequency) · {rows.filter((s) => s.last_error).length} with errors. Monitoring records signals; scheduled news cycles also create and publish stories that pass the editorial rules.</p>
      {canRun && <button type="button" className="rounded border px-3 py-1 text-sm" disabled={!!busy} onClick={() => go()}>{busy === "batch" ? "Running…" : "Run next due batch"}</button>}
      {msg && <p role="status" className="break-all rounded border p-2 text-xs">{msg}</p>}
      <section>
        <h2 className="font-semibold">Source health</h2>
        {src.isLoading ? <Loading /> : src.error ? <ErrorState error={src.error} /> : !rows.length ? <Empty>No sources.</Empty> : (
          <div className="overflow-x-auto"><table className="mt-2 w-full text-left text-xs">
            <thead><tr><th>Source</th><th>Status</th><th>Last run</th><th>Last success</th><th>Detected</th><th>Error</th><th /></tr></thead>
            <tbody>{rows.map((s) => {
              const skip = s.status !== "active" ? s.status : s.requires_credentials || s.requires_subscription ? "needs credentials — skipped" : s.blocks_automation ? "manual only" : s.consecutive_failures >= 3 ? "paused after 3 failures" : null;
              const note = !skip && (s.verification_status !== "verified" || s.cadence === "ad_hoc") ? " · manual runs only" : "";
              return (
                <tr key={s.id} className="border-t align-top">
                  <td>{s.label}</td><td>{skip ?? `active · ${s.cadence}${note}`}</td>
                  <td>{s.last_checked_at ? new Date(s.last_checked_at).toLocaleString() : "—"}</td>
                  <td>{s.last_success_at ? new Date(s.last_success_at).toLocaleString() : "—"}</td>
                  <td>{s.items_detected}</td><td className="max-w-xs text-destructive">{s.last_error}</td>
                  <td>{canRun && !skip && <button type="button" className="rounded border px-2" disabled={!!busy} onClick={() => go(s.id)}>{busy === s.id ? "…" : "Run now"}</button>}{canRun && s.consecutive_failures >= 3 && <button type="button" className="rounded border px-2" onClick={async () => { try { await reset({ data: { itemId: s.id } }); } catch (e) { setMsg((e as Error).message); } qc.invalidateQueries({ queryKey: ["mon-sources"] }); }}>Reset failures</button>}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </section>
      <section>
        <h2 className="font-semibold">Recent runs</h2>
        {runs.isLoading ? <Loading /> : runs.error ? <ErrorState error={runs.error} /> : !runs.data?.length ? <Empty>No runs yet.</Empty> : (
          <ul className="mt-2 space-y-1 text-xs">{runs.data.map((r) => (
            <li key={r.id} className="border-t pt-1">{new Date(r.started_at).toLocaleString()} · {(r.watchlist_items as { label: string } | null)?.label} · <strong>{r.status}</strong> · found {r.items_found}, new {r.new_items}, duplicates {r.duplicates}, irrelevant {r.irrelevant_items}, errors {r.errors}{r.error_message && <span className="text-destructive"> — {r.error_message}</span>}</li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}

function newsroomSummary(details: unknown) {
  const result = details as {
    publishing?: { published?: number };
    errors?: Record<string, string>;
    error?: string;
  } | null;
  const published = result?.publishing?.published;
  return {
    count: typeof published === "number" ? `${published} new articles published.` : "Publication count unavailable.",
    errors: result?.error ? [result.error] : Object.entries(result?.errors ?? {}).map(([stage, error]) => `${stage}: ${error}`),
  };
}
