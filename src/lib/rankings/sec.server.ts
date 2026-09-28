import { filingUrl, normName, normalizeCik, parseCompanyFacts, type CompanyFacts } from "./sec";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any;
const MIN_GAP_MS = 250; // ≤ 4 requests/second, far below SEC's 10/s limit
let last = 0;

export function secUserAgent(): string | null {
  const email = process.env["SEC_CONTACT_EMAIL"];
  return email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? `MLMGlobe Rankings (https://mlmglobe.com) ${email}` : null;
}

export async function secFetch(url: string, ua: string, attempts = 3): Promise<any> {
  for (let i = 0; i < attempts; i++) {
    const wait = last + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    const res = await fetch(url, { headers: { "User-Agent": ua, Accept: "application/json" } });
    if (res.ok) return res.json();
    if (res.status === 404) throw new Error("sec_not_found");
    if (res.status !== 429 && res.status < 500) throw new Error(`sec_http_${res.status}`);
    await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
  }
  throw new Error("sec_unavailable");
}

/** Sync one company. Never overwrites an approved value silently: changed values become new current rows, old kept superseded. */
export async function syncCompany(db: Db, company: { id: string; sec_cik: string }, ua: string) {
  const cik = normalizeCik(company.sec_cik)!;
  const { data: run } = await db.from("sec_sync_runs").insert({ company_id: company.id, cik, status: "running" }).select("id").single();
  let rowsNew = 0, review = 0;
  try {
    const facts = (await secFetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, ua)) as CompanyFacts;
    const years = parseCompanyFacts(facts).filter((y) => y.fiscal_year >= new Date().getUTCFullYear() - 6);
    const { data: existing } = await db.from("company_financials").select("id,fiscal_year,fiscal_year_end,accession_number,xbrl_concept,revenue_reported,origin,is_current").eq("company_id", company.id);
    // Same filing period already stored under an earlier (wrong) fiscal-year label: retire it so it can be re-labelled, not duplicated.
    for (const y of years) {
      const same = (existing ?? []).find((e: any) => e.origin === "sec_edgar" && e.fiscal_year !== y.fiscal_year && e.fiscal_year_end === y.fiscal_year_end && e.accession_number === y.accession_number && e.xbrl_concept === y.xbrl_concept);
      if (same) { const { error } = await db.from("company_financials").delete().eq("id", same.id); if (error) throw new Error(error.message.slice(0, 200)); existing!.splice(existing!.indexOf(same), 1); }
    }
    const done = new Set<number>();
    for (const y of [...years].reverse()) {
      // Two periods for one fiscal year (already flagged fiscal_year_ambiguous): store only the latest-ending one, never two "current" rows.
      if (done.has(y.fiscal_year)) continue;
      done.add(y.fiscal_year);
      const alt = years.filter((o) => o !== y && o.fiscal_year === y.fiscal_year);
      if (alt.length) y.superseded = [...y.superseded, ...alt.map((o) => ({ accession_number: o.accession_number, filing_date: o.filing_date, revenue_reported: o.revenue_reported, form_type: `${o.form_type} period ${o.fiscal_year_start}..${o.fiscal_year_end}` }))];
      const cur = (existing ?? []).find((e: any) => e.fiscal_year === y.fiscal_year && e.is_current);
      if (cur && cur.origin === "manual") continue; // manual rows are editors' decisions
      if (cur && cur.accession_number === y.accession_number && Number(cur.revenue_reported) === y.revenue_reported) continue; // duplicate
      if (cur) await db.from("company_financials").update({ is_current: false }).eq("id", cur.id);
      const { error } = await db.from("company_financials").insert({
        company_id: company.id, fiscal_year: y.fiscal_year, fiscal_year_start: y.fiscal_year_start, fiscal_year_end: y.fiscal_year_end,
        revenue_reported: y.revenue_reported, currency_reported: y.currency_reported, source_url: filingUrl(cik, y.accession_number),
        source_quality: "A", review_status: y.review_status, review_reason: y.review_reason ?? (cur ? "changed_after_previous_value" : null),
        origin: "sec_edgar", form_type: y.form_type, filing_date: y.filing_date, accession_number: y.accession_number,
        taxonomy: y.taxonomy, xbrl_concept: y.xbrl_concept,
        notes: y.superseded.length ? `Earlier reported values: ${y.superseded.map((s) => `${s.revenue_reported} (${s.form_type} ${s.accession_number})`).join("; ")}` : null,
      });
      if (error) { if (cur) await db.from("company_financials").update({ is_current: true }).eq("id", cur.id); throw new Error(error.message.slice(0, 200)); }
      rowsNew++; if (y.review_status === "needs_review") review++;
    }
    await db.from("sec_sync_runs").update({ finished_at: new Date().toISOString(), status: review ? "needs_review" : "completed", rows_new: rowsNew, rows_needs_review: review, message: `${years.length} annual periods found` }).eq("id", run.id);
    return { company_id: company.id, rowsNew, review };
  } catch (e) {
    await db.from("sec_sync_runs").update({ finished_at: new Date().toISOString(), status: "failed", message: (e as Error).message.slice(0, 300) }).eq("id", run.id);
    return { company_id: company.id, error: (e as Error).message };
  }
}

/** Daily: companies with a CIK, skipping ones synced successfully in the last 20 hours (cache). */
export async function syncDue(db: Db, opts: { force?: boolean; only?: string | undefined } = {}) {
  const ua = secUserAgent();
  if (!ua) return { skipped: "SEC contact email not configured" };
  let q = db.from("companies").select("id,sec_cik").not("sec_cik", "is", null);
  if (opts.only) q = q.eq("id", opts.only);
  const { data: companies } = await q;
  const since = new Date(Date.now() - 20 * 3600_000).toISOString();
  const results = [];
  for (const c of companies ?? []) {
    if (!opts.force) {
      const { data: recent } = await db.from("sec_sync_runs").select("id").eq("company_id", c.id).in("status", ["completed", "needs_review"]).gte("started_at", since).limit(1);
      if (recent?.length) continue;
    }
    results.push(await syncCompany(db, c, ua));
  }
  return { synced: results.length, results };
}

/** CIK suggestions from SEC's official ticker list; exact normalized-name matches only. */
export async function suggestCiks(companies: { id: string; legal_name: string; trade_name: string | null }[]) {
  const ua = secUserAgent();
  if (!ua) return { error: "SEC contact email not configured", suggestions: [] };
  const list = (await secFetch("https://www.sec.gov/files/company_tickers.json", ua)) as Record<string, { cik_str: number; ticker: string; title: string }>;
  const rows = Object.values(list);
  return {
    suggestions: companies.flatMap((c) => {
      const names = [c.legal_name, c.trade_name].filter(Boolean).map((n) => normName(n!));
      const hit = rows.filter((r) => names.includes(normName(r.title)));
      return hit.length === 1 ? [{ company_id: c.id, cik: normalizeCik(hit[0]!.cik_str)!, sec_title: hit[0]!.title, ticker: hit[0]!.ticker }] : [];
    }),
  };
}
