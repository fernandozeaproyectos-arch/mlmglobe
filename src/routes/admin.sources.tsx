import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Constants } from "@/integrations/supabase/types";
import { Crud } from "@/components/admin/Crud";
import { Guard, History, roleIn } from "@/components/admin/access";
import { Loading } from "@/components/admin/states";
import { dbMessage, must } from "@/lib/articles";
import type { Role } from "@/lib/admin-access";
import { factStatus } from "@/lib/company-facts";

const E = Constants.public.Enums;
export const Route = createFileRoute("/admin/sources")({
  component: () => <Guard section="sources" title="Sources">{(role) => <Sources role={role} />}</Guard>,
});

/** Shows whether the hostname is validated by the company's own verified domain or an ancestor's. */
function DomainOrigin({ companyId, host }: { companyId: string | null; host: string }) {
  const q = useQuery({
    queryKey: ["dom-origin", companyId, host], enabled: !!companyId,
    queryFn: async () => {
      const lineage = await must(supabase.rpc("company_lineage", { p_company_id: companyId! }));
      const ids = lineage.map((l) => l.company_id);
      const doms = await must(supabase.from("company_domains").select("normalized_domain,status,company_id,companies(legal_name)").in("company_id", ids));
      const hit = doms.filter((d) => host === d.normalized_domain || host.endsWith("." + d.normalized_domain));
      return { hit, depth: new Map(lineage.map((l) => [l.company_id, l.depth])) };
    },
  });
  if (!companyId) return <span className="text-xs">no company</span>;
  if (!q.data) return null;
  const v = q.data.hit.find((d) => d.status === "verified");
  const bad = q.data.hit.find((d) => d.status !== "verified");
  if (v) return <span className="text-xs">validated by {q.data.depth.get(v.company_id) === 0 ? "the company" : `ancestor ${(v.companies as { legal_name: string } | null)?.legal_name}`} ({v.normalized_domain})</span>;
  return <span className="text-xs font-semibold text-destructive">not validated{bad ? `: domain ${bad.normalized_domain} is ${bad.status}` : ": no matching domain"}</span>;
}

function ReviewOfficial() {
  const qc = useQueryClient();
  const [company, setCompany] = useState("");
  const [url, setUrl] = useState("");
  const [pub, setPub] = useState("");
  const [lang, setLang] = useState("en");
  const [title, setTitle] = useState("");
  const [root, setRoot] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [report, setReport] = useState<{ key: string; ok: boolean; msg: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const companies = useQuery({ queryKey: ["co-names"], queryFn: () => must(supabase.from("companies").select("id,legal_name,trade_name").order("legal_name")) });
  const facts = useQuery({
    queryKey: ["eligible-facts", company], enabled: !!company,
    queryFn: async () => factStatus(company, await must(supabase.from("company_fact_fields").select("key,label_en,value_type,storage,evidence_policy,required_for_publication").eq("active", true).order("display_order"))),
  });
  async function apply() {
    setBusy(true); setReport(null);
    const out: { key: string; ok: boolean; msg: string }[] = [];
    // One protected transaction per field so each field is accepted or rejected independently.
    for (const k of picked) {
      const { error } = await supabase.rpc("review_confirm_official_source", {
        p_company_id: company, p_url: url, p_publication_name: pub, p_source_language: lang, p_field_keys: [k],
        p_root_supports_facts: root, ...(title ? { p_source_title: title } : {}),
      });
      out.push({ key: k, ok: !error, msg: error ? dbMessage(error) : "accepted as evidence" });
    }
    setReport(out); setBusy(false); qc.invalidateQueries();
  }
  return (
    <div className="mb-6 rounded border p-4">
      <h2 className="text-lg font-semibold">Confirm official source as fact evidence (reviewer)</h2>
      <p className="text-xs text-muted-foreground">Hostname verification alone is never evidence. Enter the exact canonical page that supports the facts, then select each supported fact yourself.</p>
      <div className="grid gap-2 md:grid-cols-2 text-sm">
        <label>Company<select value={company} onChange={(e) => { setCompany(e.target.value); setPicked(new Set()); }} className="block w-full rounded border"><option value="">—</option>{companies.data?.map((c) => <option key={c.id} value={c.id}>{c.trade_name || c.legal_name}</option>)}</select></label>
        <label>Exact canonical page URL *<input value={url} onChange={(e) => setUrl(e.target.value)} className="block w-full rounded border px-1" /></label>
        <label>Publication name *<input value={pub} onChange={(e) => setPub(e.target.value)} className="block w-full rounded border px-1" /></label>
        <label>Page title<input value={title} onChange={(e) => setTitle(e.target.value)} className="block w-full rounded border px-1" /></label>
        <label>Source language (BCP 47) *<input value={lang} onChange={(e) => setLang(e.target.value)} className="block w-full rounded border px-1" /></label>
        <label><input type="checkbox" checked={root} onChange={(e) => setRoot(e.target.checked)} /> I confirm this root URL itself supports the selected facts</label>
      </div>
      {company && (facts.isLoading ? <Loading /> : (
        <table className="mt-3 w-full text-sm">
          <thead><tr className="border-b text-left"><th>Select</th><th>Field</th><th>Current value</th><th>Evidence policy</th><th>Status</th></tr></thead>
          <tbody>{facts.data?.map((f) => (
            <tr key={f.key} className="border-b">
              <td><input type="checkbox" aria-label={`Select ${f.label_en}`} disabled={f.value === null} checked={picked.has(f.key)} onChange={(e) => { const s = new Set(picked); e.target.checked ? s.add(f.key) : s.delete(f.key); setPicked(s); }} /></td>
              <td>{f.label_en}</td><td><code className="text-xs">{JSON.stringify(f.value)}</code></td><td>{f.evidence_policy}</td><td>{f.status}</td>
            </tr>
          ))}</tbody>
        </table>
      ))}
      <button type="button" disabled={busy || !company || !url || !pub || picked.size === 0} onClick={apply} className="mt-2 rounded border bg-primary px-3 py-1 text-primary-foreground disabled:opacity-50">Apply as evidence ({picked.size})</button>
      {report && <ul className="mt-2 text-sm">{report.map((r) => <li key={r.key} className={r.ok ? "" : "text-destructive"}>{r.key}: {r.ok ? "accepted" : `rejected — ${r.msg}`}</li>)}<li className="text-xs text-muted-foreground">Unselected facts were left internal.</li></ul>}
    </div>
  );
}

function Sources({ role }: { role: Role }) {
  const canEdit = roleIn(role, ["admin", "editor", "reviewer"]);
  return (
    <div>
      {roleIn(role, ["admin", "reviewer"]) && <ReviewOfficial />}
      <Crud table="sources" title="Source library" orderBy="retrieved_date" ascending={false} searchKey="publication_name" canWrite={canEdit || role === "author"} canDelete={roleIn(role, ["admin", "editor"])}
        defaults={{ verification_status: "unverified", retrieved_date: new Date().toISOString().slice(0, 10) }}
        rowActions={(r) => ["official_site", "newsroom"].includes(r["source_type"] as string) ? <DomainOrigin companyId={r["company_id"] as string | null} host={r["normalized_hostname"] as string} /> : null}
        fields={[
          { key: "publication_name", type: "text", required: true }, { key: "source_title", type: "text" }, { key: "source_type", type: "enum", options: E.source_type, required: true },
          { key: "tier", type: "enum", options: E.source_tier, required: true }, { key: "verification_status", type: "enum", options: E.source_verification_status },
          { key: "source_language", type: "text", required: true }, { key: "url", type: "text", required: true, list: false },
          { key: "company_id", type: "fk", fk: { table: "companies", label: "legal_name" }, list: false },
          { key: "published_date", type: "date", list: false }, { key: "retrieved_date", type: "date", list: false }, { key: "archive_url", type: "text", list: false },
          { key: "internal_notes", type: "textarea", list: false, help: "Internal only; never public." },
          { key: "verified_at", type: "datetime", readOnly: true, list: false },
        ]} />
      <History table="sources" />
    </div>
  );
}
