import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ErrorState, Loading } from "./states";

const KINDS = ["articles", "companies", "people", "rankings", "sources", "errors", "company_aliases", "partner_messages"];

/** Existing admin-only archive RLS decides every read, including original contact records. */
export function FlaskArchive() {
  const [kind, setKind] = useState("articles");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const rows = useQuery({
    queryKey: ["flask-archive", kind, page],
    queryFn: async () => {
      const r = await supabase.from("flask_import_records").select("original_id,target_id,target_slug,disposition,details", { count: "exact" })
        .eq("kind", kind).order("original_id").range(page * 24, page * 24 + 23);
      if (r.error) throw r.error;
      return { items: r.data ?? [], total: r.count ?? 0 };
    },
  });
  const detail = useQuery({
    queryKey: ["flask-archive-record", kind, selected],
    enabled: selected !== null,
    queryFn: async () => {
      if (selected === null) return null;
      const r = await supabase.from("flask_import_records").select("payload,details").eq("kind", kind).eq("original_id", selected).single();
      if (r.error) throw r.error;
      return r.data;
    },
  });
  return <section className="mt-10 border-t border-border pt-6" aria-labelledby="archive-title">
    <h2 id="archive-title" className="mb-4 text-xl font-semibold">Imported portal archive</h2>
    <label className="text-sm">Records <select className="ml-2 rounded border border-input bg-background p-2" value={kind} onChange={(e) => { setKind(e.target.value); setPage(0); setSelected(null); }}>
      {KINDS.map((k) => <option key={k}>{k}</option>)}
    </select></label>
    {rows.isLoading ? <Loading /> : rows.error ? <ErrorState error={rows.error} /> : <>
      <p className="my-3 text-sm text-muted-foreground">{rows.data?.total ?? 0} records</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr className="border-b border-border"><th className="p-2">Original ID</th><th>Status</th><th>Current record</th><th>Details</th></tr></thead>
        <tbody>{rows.data?.items.map((r) => <tr key={r.original_id} className="border-b border-border"><td className="p-2">{r.original_id}</td><td>{r.disposition}</td><td>{r.target_id && kind === "articles" ? <a className="underline" href={`/admin/articles/${r.target_id}`}>{r.target_slug}</a> : r.target_slug ?? "—"}</td><td><Button variant="ghost" size="sm" onClick={() => setSelected(r.original_id)}>Open record</Button></td></tr>)}</tbody>
      </table></div>
      <div className="mt-3 flex items-center gap-3"><Button variant="outline" disabled={page === 0} onClick={() => { setPage(page - 1); setSelected(null); }}>Previous</Button><span>{page + 1}</span><Button variant="outline" disabled={(page + 1) * 24 >= (rows.data?.total ?? 0)} onClick={() => { setPage(page + 1); setSelected(null); }}>Next</Button></div>
    </>}
    {selected !== null && <div className="mt-5"><h3 className="font-semibold">Record {selected}</h3>{detail.isLoading ? <Loading /> : detail.error ? <ErrorState error={detail.error} /> : <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded border border-border bg-muted p-4 text-xs">{JSON.stringify(detail.data, null, 2)}</pre>}</div>}
  </section>;
}