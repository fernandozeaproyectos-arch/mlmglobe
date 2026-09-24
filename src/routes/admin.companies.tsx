import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Constants } from "@/integrations/supabase/types";
import { Crud } from "@/components/admin/Crud";
import { Guard, History, roleIn } from "@/components/admin/access";
import { Empty, ErrorState, Loading } from "@/components/admin/states";
import { dbMessage, must } from "@/lib/articles";
import type { Role } from "@/lib/admin-access";

const E = Constants.public.Enums;
export const Route = createFileRoute("/admin/companies")({
  component: () => <Guard section="companies" title="Companies">{(role) => <Companies role={role} />}</Guard>,
});

function Regularization() {
  const q = useQuery({ queryKey: ["regularization"], queryFn: () => must(supabase.from("internal_companies_needing_regularization").select("*")) });
  if (q.isLoading || q.error || !q.data?.length) return null;
  return (
    <div className="mb-4 rounded border p-3">
      <h2 className="font-semibold">Public companies needing regularization ({q.data.length})</h2>
      <p className="text-xs text-muted-foreground">These stay public; the catalogue was tightened after publication.</p>
      <ul className="text-sm">{q.data.map((c) => <li key={c.id}>{c.legal_name}: missing {c.missing_required_facts?.join(", ")}</li>)}</ul>
    </div>
  );
}

function Companies({ role }: { role: Role }) {
  const [sel, setSel] = useState<string | null>(null);
  const writable = roleIn(role, ["admin", "editor"]);
  return (
    <div>
      <Regularization />
      <Crud table="companies" title="Company list" orderBy="legal_name" searchKey="legal_name" canWrite={writable}
        note="is_public is changed only in the company detail, after the database guard passes."
        defaults={{ status: "active" }}
        rowActions={(r) => <button type="button" className="underline" onClick={() => setSel(r["id"] as string)}>Open</button>}
        fields={[
          { key: "legal_name", type: "text", required: true }, { key: "trade_name", type: "text" }, { key: "slug", type: "text", required: true },
          { key: "status", type: "enum", options: E.company_status }, { key: "is_public", type: "bool", readOnly: true },
          { key: "origin_country_id", type: "fk", fk: { table: "countries", label: "name_en" }, list: false },
          { key: "founded_year", type: "number", list: false, help: "Leave empty if unknown; never guess." }, { key: "category", type: "text", list: false },
          { key: "parent_company_id", type: "fk", fk: { table: "companies", label: "legal_name" }, list: false },
        ]} />
      {sel && <CompanyDetail key={sel} id={sel} role={role} />}
      <History table="companies" />
    </div>
  );
}

type FieldRow = { key: string; label_en: string; value_type: string; storage: string; evidence_policy: string; required_for_publication: boolean };

export async function factStatus(companyId: string, fields: FieldRow[]) {
  const evid = await must(supabase.from("company_fact_sources").select("field_key").eq("company_id", companyId));
  return Promise.all(fields.map(async (f) => {
    const [raw, has] = await Promise.all([
      supabase.rpc("company_fact_raw_value", { p_company_id: companyId, p_field_key: f.key }),
      supabase.rpc("company_fact_has_evidence", { p_company_id: companyId, p_field_key: f.key }),
    ]);
    const value = raw.data;
    const missingValue = value === null || value === undefined;
    const attached = evid.some((e) => e.field_key === f.key);
    const status = missingValue ? "missing value" : has.data ? "complete" : attached ? "invalid evidence policy" : "missing evidence";
    return { ...f, value, status };
  }));
}

function CompanyDetail({ id, role }: { id: string; role: Role }) {
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const writable = roleIn(role, ["admin", "editor"]);
  const q = useQuery({
    queryKey: ["company", id],
    queryFn: async () => {
      const [c, fields, blockers, arts] = await Promise.all([
        must(supabase.from("companies").select("*").eq("id", id).single()),
        must(supabase.from("company_fact_fields").select("key,label_en,value_type,storage,evidence_policy,required_for_publication").eq("active", true).order("display_order")),
        must(supabase.rpc("company_publication_blockers", { p_company_id: id })),
        must(supabase.from("article_companies").select("response_required,articles(id,title,state)").eq("company_id", id)),
      ]);
      return { c, blockers: blockers ?? [], facts: await factStatus(id, fields), arts };
    },
  });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  const { c, blockers, facts, arts } = q.data!;
  const setPublic = async (v: boolean) => {
    setErr(null);
    const { error } = await supabase.from("companies").update({ is_public: v }).eq("id", id);
    if (error) setErr(dbMessage(error)); qc.invalidateQueries({ queryKey: ["company", id] }); qc.invalidateQueries({ queryKey: ["crud", "companies"] });
  };
  const markReviewed = async () => {
    const { data } = await supabase.auth.getUser();
    const { error } = await supabase.from("companies").update({ last_reviewed_at: new Date().toISOString(), last_reviewed_by: data.user?.id ?? null }).eq("id", id);
    if (error) setErr(dbMessage(error)); qc.invalidateQueries({ queryKey: ["company", id] });
  };
  return (
    <div className="mb-6 rounded border p-4">
      <h2 className="text-xl font-semibold">{c.trade_name || c.legal_name} <span className="text-sm font-normal">/{c.slug}</span></h2>
      <p className="text-sm">Last reviewed: {c.last_reviewed_at ? new Date(c.last_reviewed_at).toLocaleString() : "never"}{writable && <button type="button" className="ml-2 underline" onClick={markReviewed}>Mark reviewed now</button>}</p>
      <div className="my-3 rounded border p-3">
        <p className="font-semibold">Public status: {c.is_public ? "public" : "not public"}</p>
        {!c.is_public && blockers.length > 0 && <p className="text-sm">Cannot publish. Missing: {blockers.map((b) => facts.find((f) => f.key === b)?.label_en ?? b).join(", ")}.</p>}
        {writable && (c.is_public
          ? <button type="button" className="mt-1 rounded border px-2" onClick={() => setPublic(false)}>Unpublish</button>
          : <button type="button" disabled={blockers.length > 0} className="mt-1 rounded border px-2 disabled:opacity-50" onClick={() => setPublic(true)}>Make public</button>)}
        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      </div>
      <h3 className="font-semibold">Facts (core and dynamic)</h3>
      <p className="text-xs text-muted-foreground">A fact reaches public output only when its evidence satisfies the field’s evidence policy.</p>
      <table className="mb-4 w-full text-sm">
        <thead><tr className="border-b text-left"><th>Field</th><th>Storage</th><th>Value</th><th>Policy</th><th>Required</th><th>Status</th></tr></thead>
        <tbody>{facts.map((f) => (
          <tr key={f.key} className="border-b"><td>{f.label_en}</td><td>{f.storage}</td><td><code className="text-xs">{JSON.stringify(f.value)}</code></td><td>{f.evidence_policy}</td><td>{f.required_for_publication ? "yes" : ""}</td>
            <td className={f.status === "complete" ? "" : "font-semibold"}>{f.status}</td></tr>
        ))}</tbody>
      </table>
      <Crud table="company_fact_values" title="Dynamic fact values" filter={{ company_id: id }} canWrite={writable || role === "reviewer"} canDelete={writable} orderBy="field_key"
        defaults={{ is_current: true }}
        fields={[{ key: "field_key", type: "fk", fk: { table: "company_fact_fields", label: "label_en", value: "key" }, required: true }, { key: "value_jsonb", label: "value (JSON)", type: "json", required: true }, { key: "is_current", type: "bool" }, { key: "valid_from", type: "date" }, { key: "valid_to", type: "date" }]} />
      <Crud table="company_fact_sources" title="Fact evidence" filter={{ company_id: id }} canWrite={roleIn(role, ["admin", "editor", "reviewer"])} canDelete={roleIn(role, ["admin", "editor", "reviewer"])} orderBy="field_key"
        fields={[{ key: "field_key", type: "fk", fk: { table: "company_fact_fields", label: "label_en", value: "key" }, required: true }, { key: "source_id", type: "fk", fk: { table: "sources", label: "url" }, required: true }, { key: "fact_value_id", type: "text", help: "Dynamic value id (dynamic fields only)" }, { key: "note", type: "text" }]} />
      <Crud table="company_domains" title="Domains" filter={{ company_id: id }} canWrite={roleIn(role, ["admin", "editor", "reviewer"])} canDelete={writable} orderBy="normalized_domain"
        defaults={{ status: "unverified", domain_type: "corporate" }}
        note="Verification (status verified) requires an authorized reviewer; rejected domains block official sources."
        fields={[{ key: "normalized_domain", type: "text", required: true }, { key: "domain_type", type: "enum", options: E.domain_type }, { key: "status", type: "enum", options: E.domain_status }, { key: "evidence_url", type: "text" }, { key: "verified_at", type: "datetime", readOnly: true }]} />
      <Crud table="company_markets" title="Markets (source required)" filter={{ company_id: id }} canWrite={writable} canDelete={writable} orderBy="entry_date"
        fields={[{ key: "country_id", type: "fk", fk: { table: "countries", label: "name_en" }, required: true }, { key: "status", type: "enum", options: E.market_status, required: true }, { key: "entry_date", type: "date" }, { key: "exit_date", type: "date" }, { key: "operation_type", type: "text" }, { key: "source_id", type: "fk", fk: { table: "sources", label: "url" }, required: true }]} />
      <Crud table="company_people" title="People (source required)" filter={{ company_id: id }} canWrite={writable} canDelete={writable} orderBy="start_date"
        fields={[{ key: "person_id", type: "fk", fk: { table: "people", label: "full_name" }, required: true }, { key: "role_title", type: "text", required: true }, { key: "rank_title", type: "text" }, { key: "start_date", type: "date" }, { key: "end_date", type: "date" }, { key: "source_id", type: "fk", fk: { table: "sources", label: "url" }, required: true }]} />
      <h3 className="font-semibold">Articles</h3>
      {!arts.length ? <Empty>No linked articles.</Empty> : (
        <ul className="text-sm">{arts.map((a) => {
          const x = a.articles as { id: string; title: string; state: string } | null;
          return x && <li key={x.id}><Link to="/admin/articles/$id" params={{ id: x.id }} className="underline">{x.title}</Link> ({x.state}){a.response_required && " · response required"}</li>;
        })}</ul>
      )}
    </div>
  );
}
