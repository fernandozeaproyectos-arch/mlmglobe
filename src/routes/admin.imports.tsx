import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Guard, roleIn } from "@/components/admin/access";
import { ErrorState, Loading } from "@/components/admin/states";
import { download, parseCsv, toCsv } from "@/lib/csv";
import { HEADERS, ORDER, planImport, type Kind, type Plan, type Ref } from "@/lib/imports";
import { dbMessage, must } from "@/lib/articles";
import type { Role } from "@/lib/admin-access";
import { FlaskArchive } from "@/components/admin/FlaskArchive";

export const Route = createFileRoute("/admin/imports")({
  beforeLoad: () => ({}),
  head: () => ({ meta: [
    { title: "Imports | MLM Globe administration" },
    { name: "description", content: "Private MLM Globe imports and preserved portal records." },
    { property: "og:title", content: "Imports | MLM Globe administration" },
    { property: "og:description", content: "Private MLM Globe import management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex, nofollow" },
  ] }),
  component: () => <Guard section="imports" title="Imports">{(role, uid) => <Imports role={role} uid={uid} />}</Guard>,
});

const memo = <T,>(f: (v: string) => Promise<T>) => { const m = new Map<string, Promise<T>>(); return (v: string) => { if (!m.has(v)) m.set(v, f(v)); return m.get(v)!; }; };

async function loadRef(role: Role, uid: string): Promise<Ref> {
  const [countries, companies, domains, watch] = await Promise.all([
    must(supabase.from("countries").select("id,iso_code")),
    must(supabase.from("companies").select("*")),
    must(supabase.from("company_domains").select("*")),
    must(supabase.from("watchlist_items").select("*")),
  ]);
  return {
    countries: new Map(countries.map((c) => [c.iso_code, c.id])),
    companies: new Map(companies.map((c) => [c.slug, c as never])),
    domains: domains as never, watch: watch as never,
    canVerify: roleIn(role, ["admin", "reviewer"]), userId: uid, now: new Date().toISOString(),
    normHost: memo(async (v) => (await supabase.rpc("normalize_hostname", { p: v })).data ?? null),
    normUrl: memo(async (v) => (await supabase.rpc("normalize_url", { p: v })).data ?? null),
    validHost: memo(async (v) => !!(await supabase.rpc("is_valid_hostname", { p: v })).data),
    bcp47: memo(async (v) => !!(await supabase.rpc("is_valid_bcp47", { p: v })).data),
  };
}

async function exportCsv(kind: Kind) {
  if (kind === "companies") {
    const rows = await must(supabase.from("companies").select("slug,legal_name,trade_name,founded_year,category,status,is_public,internal_notes,countries(iso_code),parent:companies!companies_parent_company_id_fkey(slug)").order("slug"));
    return toCsv(HEADERS.companies, rows.map((r) => [r.slug, r.legal_name, r.trade_name, (r.countries as { iso_code: string } | null)?.iso_code, r.founded_year, r.category, r.status, (r.parent as unknown as { slug: string } | null)?.slug, r.is_public, (r as { internal_notes?: string | null }).internal_notes]));
  }
  if (kind === "domains") {
    const rows = await must(supabase.from("company_domains").select("normalized_domain,domain_type,status,evidence_url,internal_notes,companies(slug)").order("normalized_domain"));
    return toCsv(HEADERS.domains, rows.map((r) => [(r.companies as { slug: string } | null)?.slug, r.normalized_domain, r.domain_type, r.status, r.evidence_url, (r as { internal_notes?: string | null }).internal_notes]));
  }
  const rows = await must(supabase.from("watchlist_items").select("*,companies(slug),countries(iso_code)").order("source_key"));
  return toCsv(HEADERS.watchlist, rows.map((r) => [r.source_key, r.label, r.kind, r.source_type_on_conversion, r.url, r.query_template, r.tier,
    (r.companies as { slug: string } | null)?.slug, (r.countries as { iso_code: string } | null)?.iso_code, r.source_language, r.cadence, r.desk, r.status,
    r.is_competitor, r.requires_subscription, r.blocks_automation, r.verification_status, r.notes]));
}

function Imports({ role, uid }: { role: Role; uid: string }) {
  const [kind, setKind] = useState<Kind>("companies");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [results, setResults] = useState<{ line: number; key: string; ok: boolean; msg: string }[] | null>(null);

  async function onFile(file: File) {
    setPlan(null); setResults(null); setErr(null); setBusy(true);
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      const { header, rows } = parseCsv(text);
      setPlan(await planImport(kind, header, rows, await loadRef(role, uid)));
    } catch (e) { setErr(e instanceof TypeError ? new Error("The file is not valid UTF-8.") : e); }
    setBusy(false);
  }

  async function commit() {
    if (!plan) return;
    setBusy(true);
    const out: { line: number; key: string; ok: boolean; msg: string }[] = [];
    const table = plan.kind === "companies" ? "companies" : plan.kind === "domains" ? "company_domains" : "watchlist_items";
    for (const r of plan.rows.filter((x) => x.action === "create" || x.action === "update")) {
      const res = r.action === "create"
        ? await supabase.from(table).insert(r.payload as never)
        : await supabase.from(table).update(r.payload as never).eq("id", r.existingId!);
      out.push({ line: r.line, key: r.key, ok: !res.error, msg: res.error ? dbMessage(res.error) : r.action });
    }
    if (plan.kind === "companies") {
      const all = await must(supabase.from("companies").select("id,slug,parent_company_id"));
      const bySlug = new Map(all.map((c) => [c.slug, c]));
      for (const r of plan.rows.filter((x) => x.parentSlug && x.action !== "rejected")) {
        const c = bySlug.get(r.key), p = bySlug.get(r.parentSlug!);
        if (!c || !p || c.parent_company_id === p.id) continue;
        const { error } = await supabase.from("companies").update({ parent_company_id: p.id }).eq("id", c.id);
        out.push({ line: r.line, key: r.key, ok: !error, msg: error ? `parent: ${dbMessage(error)}` : "parent set" });
      }
    }
    setResults(out); setBusy(false);
  }

  const counts = plan?.rows.reduce<Record<string, number>>((a, r) => ((a[r.action] = (a[r.action] ?? 0) + 1), a), {});
  return (
    <div>
      <p className="mb-2 text-sm">Import order is enforced: companies, then company domains, then watchlist items. A file whose prerequisites are missing is refused.</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">File type{" "}
          <select value={kind} onChange={(e) => { setKind(e.target.value as Kind); setPlan(null); }} className="rounded border px-2 py-1">
            {ORDER.map((k, i) => <option key={k} value={k}>{i + 1}. {k}</option>)}
          </select>
        </label>
        <label className="text-sm">UTF-8 CSV <input type="file" accept=".csv,text/csv" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} /></label>
        <button type="button" className="rounded border px-2 py-1 text-sm" onClick={async () => download(`${kind}.csv`, await exportCsv(kind))}>Export current {kind} CSV</button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Columns: {HEADERS[kind].join(",")}</p>
      {busy && <Loading label="Working…" />}
      {!!err && <ErrorState error={err} />}
      {plan?.refused && <div role="alert" className="mt-3 rounded border border-destructive p-3 text-destructive">Refused: {plan.refused}</div>}
      {plan && !plan.refused && (
        <div className="mt-4">
          <p className="font-semibold">Preview: {["create", "update", "unchanged", "rejected"].map((k) => `${counts?.[k] ?? 0} ${k === "create" ? "created" : k === "update" ? "updated" : k}`).join(" · ")}</p>
          <p className="text-xs text-muted-foreground">Nothing is written until you confirm. Rejected rows are skipped.</p>
          <button type="button" disabled={busy || !plan.rows.some((r) => r.action === "create" || r.action === "update")} className="my-2 rounded border bg-primary px-3 py-1 text-primary-foreground disabled:opacity-50" onClick={commit}>Write created and updated rows</button>
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-b text-left"><th className="p-1">Line</th><th>Key</th><th>Result</th><th>Details</th></tr></thead>
            <tbody>{plan.rows.map((r) => (
              <tr key={r.line} className="border-b align-top">
                <td className="p-1">{r.line}</td><td>{r.key}</td><td className={r.action === "rejected" ? "font-semibold text-destructive" : ""}>{r.action}</td>
                <td>{r.issues.map((i) => <div key={i.column + i.message}>Row {r.line}, column <strong>{i.column}</strong>: {i.message}</div>)}{r.notes.map((n) => <div key={n} className="text-xs text-muted-foreground">{n}</div>)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {results && (
        <div className="mt-4">
          <h2 className="font-semibold">Write results: {results.filter((r) => r.ok).length} ok, {results.filter((r) => !r.ok).length} failed</h2>
          <ul className="text-sm">{results.map((r, i) => <li key={i} className={r.ok ? "" : "text-destructive"}>Line {r.line} {r.key}: {r.msg}</li>)}</ul>
        </div>
      )}
      {role === "admin" && <FlaskArchive />}
    </div>
  );
}
