import type { SupabaseClient } from "@supabase/supabase-js";

/** Supabase caps a response at 1,000 rows; never silently truncate the company catalog. */
export async function companyCatalog(db: SupabaseClient) {
  const companies: { id: string; legal_name: string | null; trade_name: string | null }[] = [];
  for (let offset = 0; ; offset += 500) {
    const page = await db.from("companies").select("id,legal_name,trade_name").is("canonical_company_id", null).order("id").range(offset, offset + 499);
    if (page.error) throw new Error(`Company catalog: ${page.error.message}`);
    companies.push(...(page.data ?? []));
    if ((page.data ?? []).length < 500) return companies;
  }
}

export const catalogNames = (companies: Awaited<ReturnType<typeof companyCatalog>>) =>
  companies.flatMap(company => [company.trade_name, company.legal_name]).filter((name): name is string => !!name);
