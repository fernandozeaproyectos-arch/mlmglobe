import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Guard } from "@/components/admin/access";
import { Empty, ErrorState, Loading } from "@/components/admin/states";

export const Route = createFileRoute("/admin/audit")({
  head: () => ({ meta: [{ title: "Audit log — MLM Globe admin" }, { name: "robots", content: "noindex" }] }),
  component: () => <Guard section="audit" title="Audit log">{() => <Audit />}</Guard>,
});

const TABLES = ["", "articles", "article_state_history", "watch_signals", "signal_evidence", "watch_checks", "monitoring_runs", "watchlist_items", "authors", "profiles", "site_settings"];

function Audit() {
  const [table, setTable] = useState("");
  const q = useQuery({
    queryKey: ["audit", table],
    queryFn: async () => {
      let r = supabase.from("editorial_activity_log").select("id,occurred_at,actor_id,action,table_name").order("occurred_at", { ascending: false }).limit(200);
      if (table) r = r.eq("table_name", table);
      const { data, error } = await r;
      if (error) throw error;
      return data;
    },
  });
  return (
    <div className="space-y-3">
      <Events />
      <h2 className="mt-6 font-semibold">Row changes</h2>
      <p className="text-sm">Every change is recorded with who made it and when. Automated monitoring appears as "system". This log is admin-only and never public.</p>
      <label className="text-sm">Area <select className="ml-2 rounded border px-2 py-1" value={table} onChange={(e) => setTable(e.target.value)}>{TABLES.map((t) => <option key={t} value={t}>{t || "all"}</option>)}</select></label>
      {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? <Empty>No records yet.</Empty> : (
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left"><th>When</th><th>Area</th><th>Action</th><th>Actor</th></tr></thead>
          <tbody>{q.data.map((r) => <tr key={r.id} className="border-t"><td>{new Date(r.occurred_at).toLocaleString()}</td><td>{r.table_name}</td><td>{r.action}</td><td className="font-mono text-xs">{r.actor_id ? r.actor_id.slice(0, 8) : "system"}</td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}

/** Dedicated editorial events: evidence retrieval, regeneration, response requests/overrides, verification, address changes. */
function Events() {
  const q = useQuery({
    queryKey: ["editorial-events"],
    queryFn: async () => {
      const { data, error } = await supabase.from("editorial_events" as never).select("id,occurred_at,event_type,actor_id,article_id,signal_id,details").order("occurred_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data as unknown as { id: number; occurred_at: string; event_type: string; actor_id: string | null; article_id: string | null; details: Record<string, unknown> }[];
    },
  });
  return (
    <section>
      <h2 className="font-semibold">Editorial events</h2>
      {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? <Empty>No editorial events recorded yet.</Empty> : (
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left"><th>When</th><th>Event</th><th>Actor</th><th>Details</th></tr></thead>
          <tbody>{q.data.map((r) => <tr key={r.id} className="border-t align-top"><td>{new Date(r.occurred_at).toLocaleString()}</td><td>{r.event_type}</td><td className="font-mono text-xs">{r.actor_id ? r.actor_id.slice(0, 8) : "system"}</td><td className="max-w-md break-words font-mono text-xs">{JSON.stringify(r.details).slice(0, 300)}</td></tr>)}</tbody></table></div>
      )}
    </section>
  );
}
