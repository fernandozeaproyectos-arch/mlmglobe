import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Constants } from "@/integrations/supabase/types";
import { Crud } from "@/components/admin/Crud";
import { Guard, History } from "@/components/admin/access";
import { dbMessage, must } from "@/lib/articles";

const E = Constants.public.Enums;
export const Route = createFileRoute("/admin/fact-fields")({
  component: () => <Guard section="fact-fields" title="Fact-field settings">{() => <FactFields />}</Guard>,
});

/** Counts public companies that would fail if this field became required. */
async function impact(key: string) {
  const pubs = await must(supabase.from("companies").select("id,legal_name").eq("is_public", true));
  const fails = [];
  for (const c of pubs) {
    const [raw, ev] = await Promise.all([
      supabase.rpc("company_fact_raw_value", { p_company_id: c.id, p_field_key: key }),
      supabase.rpc("company_fact_has_evidence", { p_company_id: c.id, p_field_key: key }),
    ]);
    if (raw.data === null || !ev.data) fails.push(c.legal_name ?? c.id);
  }
  return fails;
}

function RequireToggle() {
  const qc = useQueryClient();
  const fields = useQuery({ queryKey: ["crud", "company_fact_fields", "toggle"], queryFn: () => must(supabase.from("company_fact_fields").select("key,label_en,required_for_publication").order("display_order")) });
  const [preview, setPreview] = useState<{ key: string; fails: string[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const set = async (key: string, v: boolean) => {
    setErr(null);
    const { error } = await supabase.from("company_fact_fields").update({ required_for_publication: v }).eq("key", key);
    if (error) setErr(dbMessage(error)); setPreview(null); qc.invalidateQueries();
  };
  return (
    <div className="mb-6 rounded border p-3">
      <h2 className="font-semibold">Required for publication</h2>
      <p className="text-xs text-muted-foreground">Tightening never unpublishes a company: failing public companies go to the internal regularization list. Every change is logged.</p>
      <ul className="text-sm">{fields.data?.map((f) => (
        <li key={f.key} className="py-1">
          {f.label_en}: <strong>{f.required_for_publication ? "required" : "optional"}</strong>{" "}
          {f.required_for_publication
            ? <button type="button" className="underline" onClick={() => set(f.key, false)}>Make optional</button>
            : <button type="button" className="underline" onClick={async () => setPreview({ key: f.key, fails: await impact(f.key) })}>Make required…</button>}
          {preview?.key === f.key && (
            <div className="ml-4 rounded border p-2">
              <p>{preview.fails.length} public compan{preview.fails.length === 1 ? "y" : "ies"} would fail{preview.fails.length ? `: ${preview.fails.join(", ")}` : ""}.</p>
              <button type="button" className="mr-2 rounded border px-2" onClick={() => set(f.key, true)}>Confirm</button>
              <button type="button" className="rounded border px-2" onClick={() => setPreview(null)}>Cancel</button>
            </div>
          )}
        </li>
      ))}</ul>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
    </div>
  );
}

function FactFields() {
  return (
    <div>
      <RequireToggle />
      <Crud table="company_fact_fields" title="Fact catalogue" pk={["key"]} orderBy="display_order" canWrite canDelete={false}
        note="New fields are dynamic and need no migration. Core fields map to company columns."
        defaults={{ storage: "dynamic", active: true, required_for_publication: false, display_order: 100 }}
        fields={[
          { key: "key", type: "text", required: true, help: "lowercase, e.g. headquarters_city" }, { key: "label_en", type: "text", required: true }, { key: "label_es", type: "text", required: true },
          { key: "value_type", type: "enum", options: E.company_fact_value_type, required: true }, { key: "evidence_policy", type: "enum", options: E.evidence_policy, required: true },
          { key: "storage", type: "enum", options: E.company_fact_storage, readOnly: true }, { key: "required_for_publication", type: "bool", readOnly: true },
          { key: "active", type: "bool" }, { key: "display_order", type: "number" },
        ]} />
      <History table="company_fact_fields" />
    </div>
  );
}
