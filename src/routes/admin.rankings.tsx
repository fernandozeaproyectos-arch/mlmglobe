import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Constants } from "@/integrations/supabase/types";
import { Crud } from "@/components/admin/Crud";
import { Guard, History } from "@/components/admin/access";
import { Empty, ErrorState, Loading } from "@/components/admin/states";
import { must } from "@/lib/articles";
import { AccountsAdmin, CorrectionRequestsAdmin, FinancialsAdmin, GlobalRevenueAdmin, MetricHistoryAdmin, SecAdmin } from "@/components/admin/RankingsPhase1";

const E = Constants.public.Enums;
export const Route = createFileRoute("/admin/rankings")({
  component: () => <Guard section="rankings" title="Rankings">{() => <Rankings />}</Guard>,
});

const TABS = ["Global Revenue", "Financials", "SEC", "Official accounts", "Metric history", "Correction requests", "Breakdown", "Metrics", "Snapshots", "Methodologies", "Editions", "Entries", "Entry metrics", "Entry sources", "Corrections"] as const;

function Breakdown() {
  const [ed, setEd] = useState("");
  const editions = useQuery({ queryKey: ["editions"], queryFn: () => must(supabase.from("ranking_editions").select("id,title_en,state,participant_kind").order("created_at", { ascending: false })) });
  const q = useQuery({
    queryKey: ["breakdown", ed], enabled: !!ed,
    queryFn: async () => {
      const [entries, blockers] = await Promise.all([
        must(supabase.from("ranking_entries").select("id,position,score,companies(legal_name),countries(name_en),people(full_name),ranking_entry_metrics(raw_value,normalized_value,weight,contribution,calculation_note,metric_snapshots(metric_key))").eq("edition_id", ed).order("position")),
        must(supabase.rpc("ranking_edition_blockers", { p_edition_id: ed })),
      ]);
      return { entries, blockers };
    },
  });
  return (
    <div>
      <select aria-label="Edition" value={ed} onChange={(e) => setEd(e.target.value)} className="rounded border"><option value="">Choose an edition…</option>{editions.data?.map((e) => <option key={e.id} value={e.id}>{e.title_en} ({e.state}, {e.participant_kind})</option>)}</select>
      {ed && (q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : (
        <>
          {q.data!.blockers?.length ? <p className="my-2 text-sm">Publication blockers: {q.data!.blockers.join(", ")}</p> : <p className="my-2 text-sm">No publication blockers.</p>}
          {!q.data!.entries.length ? <Empty>No entries.</Empty> : q.data!.entries.map((en) => {
            const name = [(en.companies as { legal_name: string } | null)?.legal_name, (en.countries as { name_en: string } | null)?.name_en, (en.people as { full_name: string } | null)?.full_name].filter(Boolean).join(" · ");
            return (
              <div key={en.id} className="mb-3">
                <p className="font-semibold">#{en.position} {name} — score {en.score}</p>
                <table className="w-full text-sm"><thead><tr className="border-b text-left"><th>Metric</th><th>Raw</th><th>Normalized</th><th>Weight</th><th>Contribution</th><th>Note</th></tr></thead>
                  <tbody>{(en.ranking_entry_metrics as { raw_value: number; normalized_value: number; weight: number; contribution: number; calculation_note: string | null; metric_snapshots: { metric_key: string } | null }[]).map((m, i) => (
                    <tr key={i} className="border-b"><td>{m.metric_snapshots?.metric_key}</td><td>{m.raw_value}</td><td>{m.normalized_value}</td><td>{m.weight}</td><td>{m.contribution}</td><td>{m.calculation_note}</td></tr>
                  ))}</tbody></table>
              </div>
            );
          })}
        </>
      ))}
    </div>
  );
}

function Rankings() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Global Revenue");
  const src = { type: "fk" as const, fk: { table: "sources", label: "url" } };
  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">Payment, advertising, partner status and MLM Globe traffic never affect a ranking; commercial metrics are refused by the database.</p>
      <div role="tablist" className="mb-4 flex flex-wrap gap-1">{TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} type="button" className={`rounded border px-2 py-1 text-sm ${tab === t ? "font-semibold underline" : ""}`} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab === "Global Revenue" && <GlobalRevenueAdmin canPublish />}
      {tab === "Financials" && <FinancialsAdmin />}
      {tab === "SEC" && <SecAdmin />}
      {tab === "Official accounts" && <AccountsAdmin />}
      {tab === "Metric history" && <MetricHistoryAdmin />}
      {tab === "Correction requests" && <CorrectionRequestsAdmin />}
      {tab === "Breakdown" && <Breakdown />}
      {tab === "Metrics" && <Crud table="metric_definitions" title="Metric definitions" pk={["metric_key"]} orderBy="metric_key" canWrite canDelete defaults={{ active: true, allowed_source_tiers: ["tier_a", "tier_b"] }}
        fields={[{ key: "metric_key", type: "text", required: true }, { key: "label_en", type: "text", required: true }, { key: "label_es", type: "text", required: true }, { key: "unit", type: "text", required: true }, { key: "favorable_direction", type: "text", required: true, help: "higher or lower" }, { key: "periodicity", type: "text", required: true }, { key: "normalization_method", type: "text", required: true }, { key: "allowed_source_tiers", type: "array", help: "comma-separated tiers" }, { key: "active", type: "bool" }, { key: "description_en", type: "textarea", required: true, list: false }, { key: "description_es", type: "textarea", required: true, list: false }, { key: "methodology_notes", type: "textarea", list: false }]} />}
      {tab === "Snapshots" && <Crud table="metric_snapshots" title="Metric snapshots" orderBy="captured_at" ascending={false} canWrite canDelete
        fields={[{ key: "metric_key", type: "fk", fk: { table: "metric_definitions", label: "label_en", value: "metric_key" }, required: true }, { key: "value", type: "number", required: true }, { key: "figure_basis", type: "enum", options: E.figure_basis, required: true }, { key: "captured_at", type: "datetime", required: true }, { key: "company_id", type: "fk", fk: { table: "companies", label: "legal_name" } }, { key: "country_id", type: "fk", fk: { table: "countries", label: "name_en" } }, { key: "person_id", type: "fk", fk: { table: "people", label: "full_name" } }, { key: "source_id", ...src, required: true }, { key: "methodology_version", type: "text", required: true }]} />}
      {tab === "Methodologies" && <Crud table="ranking_methodologies" title="Methodologies" orderBy="slug" canWrite canDelete defaults={{ active: true }}
        fields={[{ key: "slug", type: "text", required: true }, { key: "version", type: "text", required: true }, { key: "name_en", type: "text", required: true }, { key: "name_es", type: "text", required: true }, { key: "score_method", type: "text", required: true }, { key: "active", type: "bool" }, { key: "description_en", type: "textarea", required: true, list: false }, { key: "description_es", type: "textarea", required: true, list: false }]} />}
      {tab === "Editions" && <Crud table="ranking_editions" title="Editions" orderBy="created_at" ascending={false} canWrite canDelete defaults={{ state: "draft" }}
        note="Participant kinds: company, country, company_country, person. Published editions are locked; use corrections."
        fields={[{ key: "title_en", type: "text", required: true }, { key: "title_es", type: "text", required: true }, { key: "slug", type: "text", required: true }, { key: "participant_kind", type: "enum", options: ["company", "country", "company_country", "person"], required: true }, { key: "state", type: "enum", options: E.ranking_state }, { key: "methodology_id", type: "fk", fk: { table: "ranking_methodologies", label: "name_en" }, required: true }, { key: "cutoff_date", type: "date" }, { key: "published_at", type: "datetime", readOnly: true }]} />}
      {tab === "Entries" && <Crud table="ranking_entries" title="Entries" orderBy="position" canWrite canDelete
        note="Company, country, company + country, or person. Score is recomputed from entry metrics."
        fields={[{ key: "edition_id", type: "fk", fk: { table: "ranking_editions", label: "title_en" }, required: true }, { key: "position", type: "number", required: true }, { key: "company_id", type: "fk", fk: { table: "companies", label: "legal_name" } }, { key: "country_id", type: "fk", fk: { table: "countries", label: "name_en" } }, { key: "person_id", type: "fk", fk: { table: "people", label: "full_name" } }, { key: "score", type: "number", readOnly: true }]} />}
      {tab === "Entry metrics" && <Crud table="ranking_entry_metrics" title="Entry metrics" orderBy="created_at" canWrite canDelete
        fields={[{ key: "entry_id", type: "fk", fk: { table: "ranking_entries", label: "position" }, required: true }, { key: "metric_snapshot_id", type: "fk", fk: { table: "metric_snapshots", label: "metric_key" }, required: true }, { key: "raw_value", type: "number", required: true }, { key: "normalized_value", type: "number", required: true }, { key: "weight", type: "number", required: true }, { key: "contribution", type: "number", required: true }, { key: "calculation_note", type: "text" }]} />}
      {tab === "Entry sources" && <Crud table="ranking_entry_sources" title="Entry sources" pk={["entry_id", "source_id"]} orderBy="created_at" canWrite canDelete
        fields={[{ key: "entry_id", type: "fk", fk: { table: "ranking_entries", label: "position" }, required: true }, { key: "source_id", ...src, required: true }, { key: "note", type: "text" }]} />}
      {tab === "Corrections" && <Crud table="ranking_corrections" title="Corrections (immutable)" orderBy="created_at" ascending={false} canWrite insertOnly
        fields={[{ key: "edition_id", type: "fk", fk: { table: "ranking_editions", label: "title_en" }, required: true }, { key: "entry_id", type: "fk", fk: { table: "ranking_entries", label: "position" } }, { key: "internal_reason", type: "textarea", required: true }, { key: "public_note", type: "textarea" }]} />}
      <History table="ranking_editions" />
    </div>
  );
}
