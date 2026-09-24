import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Constants } from "@/integrations/supabase/types";
import { Crud } from "@/components/admin/Crud";
import { Guard, History, roleIn } from "@/components/admin/access";
import { Empty, ErrorState, Loading } from "@/components/admin/states";
import { must } from "@/lib/articles";
import type { Role } from "@/lib/admin-access";

const E = Constants.public.Enums;
export const Route = createFileRoute("/admin/people")({
  component: () => <Guard section="people" title="People and distributors">{(role) => <People role={role} />}</Guard>,
});

function Visibility() {
  const q = useQuery({
    queryKey: ["people-visibility"],
    queryFn: async () => {
      const [people, arts, ranks] = await Promise.all([
        must(supabase.from("people").select("id,full_name,person_type,is_public").order("full_name").limit(500)),
        must(supabase.from("article_people").select("person_id,articles!inner(state)").in("articles.state", ["published", "corrected"])),
        must(supabase.from("ranking_entries").select("person_id,ranking_editions!inner(state)").eq("ranking_editions.state", "published").not("person_id", "is", null)),
      ]);
      const a = new Set(arts.map((x) => x.person_id)), r = new Set(ranks.map((x) => x.person_id));
      const eff = await Promise.all(people.map(async (p) => (await supabase.rpc("person_public_eligible", { p_person_id: p.id })).data ?? false));
      return people.map((p, i) => ({ ...p, effective: p.is_public && eff[i], viaArticle: a.has(p.id), viaRanking: r.has(p.id) }));
    },
  });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  if (!q.data?.length) return <Empty>No people.</Empty>;
  return (
    <table className="mb-6 w-full text-sm">
      <caption className="text-left font-semibold">Visibility</caption>
      <thead><tr className="border-b text-left"><th>Name</th><th>Type</th><th>Stored public flag</th><th>Effective visibility</th><th>Eligibility from</th></tr></thead>
      <tbody>{q.data.map((p) => (
        <tr key={p.id} className="border-b"><td>{p.full_name}</td><td>{p.person_type}</td><td>{p.is_public ? "on" : "off"}</td><td>{p.effective ? "visible" : "hidden"}</td>
          <td>{p.viaArticle && p.viaRanking ? "article and ranking" : p.viaArticle ? "article" : p.viaRanking ? "ranking" : "none"}</td></tr>
      ))}</tbody>
    </table>
  );
}

function People({ role }: { role: Role }) {
  const w = roleIn(role, ["admin", "editor"]);
  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">Editorial profiles for executives, founders, field leaders and distributors. No income fields are stored.</p>
      <Visibility />
      <Crud table="people" title="People" orderBy="full_name" searchKey="full_name" canWrite={w || roleIn(role, ["reviewer", "author"])} canDelete={w}
        defaults={{ is_public: false, public_links: [] }}
        fields={[
          { key: "full_name", type: "text", required: true }, { key: "slug", type: "text", required: true }, { key: "person_type", type: "enum", options: E.person_type, required: true },
          { key: "is_public", type: "bool", help: "Stored flag; effective visibility also needs a published article or ranking." },
          { key: "country_id", type: "fk", fk: { table: "countries", label: "name_en" } },
          { key: "biography_en", type: "textarea", list: false }, { key: "biography_es", type: "textarea", list: false }, { key: "public_links", type: "json", list: false },
        ]} />
      <Crud table="company_people" title="Affiliations (source required)" orderBy="start_date" canWrite={w} canDelete={w}
        fields={[{ key: "person_id", type: "fk", fk: { table: "people", label: "full_name" }, required: true }, { key: "company_id", type: "fk", fk: { table: "companies", label: "legal_name" }, required: true }, { key: "role_title", type: "text", required: true }, { key: "rank_title", type: "text" }, { key: "start_date", type: "date" }, { key: "end_date", type: "date" }, { key: "source_id", type: "fk", fk: { table: "sources", label: "url" }, required: true }]} />
      <History table="people" />
    </div>
  );
}
