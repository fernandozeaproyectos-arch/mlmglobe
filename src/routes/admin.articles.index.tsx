import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Empty, ErrorState, Loading } from "@/components/admin/states";
import { must, type ArticleState } from "@/lib/articles";

const STATES: (ArticleState | "all")[] = ["all", "draft", "pending_verification", "in_review", "pending_translation", "scheduled", "published", "corrected", "retired"];

export const Route = createFileRoute("/admin/articles/")({
  component: Queue,
});

function Queue() {
  const { adminAuth } = Route.useRouteContext();
  const role = adminAuth.status === "ok" ? adminAuth.profile.role : null;
  const [state, setState] = useState<(typeof STATES)[number]>("all");
  // RLS returns only the rows this role may read; the filter below is a view filter only.
  const q = useQuery({
    queryKey: ["article-queue", state],
    queryFn: () => {
      let s = supabase.from("articles")
        .select("id,title,state,nature,format,article_language,editorial_risk,updated_at,scheduled_for,authors!articles_author_id_fkey(display_name)")
        .order("updated_at", { ascending: false }).limit(200);
      if (state !== "all") s = s.eq("state", state);
      return must(s);
    },
  });
  return (
    <section aria-labelledby="q-title">
      <div className="mb-4 flex items-center justify-between">
        <h1 id="q-title" className="text-2xl font-semibold">Article queue</h1>
        <Link to="/admin/articles/new" className="rounded border px-3 py-1.5">New article</Link>
      </div>
      <p className="mb-3 text-sm text-muted-foreground">Showing what your role ({role}) may read.</p>
      <label className="mb-3 block text-sm">State{" "}
        <select value={state} onChange={(e) => setState(e.target.value as ArticleState)} className="rounded border px-2 py-1">
          {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? <Empty>No articles.</Empty> : (
        <table className="w-full border-collapse text-sm">
          <thead><tr className="border-b text-left"><th className="p-2">Title</th><th>Lang</th><th>State</th><th>Nature</th><th>Format</th><th>Risk</th><th>Author</th><th>Updated</th></tr></thead>
          <tbody>
            {q.data.map((a) => (
              <tr key={a.id} className="border-b">
                <td className="p-2"><Link to="/admin/articles/$id" params={{ id: a.id }} className="underline">{a.title}</Link></td>
                <td>{a.article_language}</td><td>{a.state}</td><td>{a.nature}</td><td>{a.format}</td><td>{a.editorial_risk}</td>
                <td>{(a.authors as { display_name: string } | null)?.display_name}</td>
                <td>{new Date(a.updated_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
