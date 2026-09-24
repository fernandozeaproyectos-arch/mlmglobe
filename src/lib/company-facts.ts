import { supabase } from "@/integrations/supabase/client";
import { must } from "@/lib/articles";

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

