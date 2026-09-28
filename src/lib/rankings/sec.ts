/** Pure, deterministic SEC EDGAR companyfacts parsing. No network, no AI. */

export const ANNUAL_FORMS = ["10-K", "10-K/A", "20-F", "20-F/A", "40-F", "40-F/A"] as const;
/** Controlled list of accepted consolidated revenue concepts, in preference order. Never summed. */
export const REVENUE_CONCEPTS: { taxonomy: "us-gaap" | "ifrs-full"; concept: string }[] = [
  { taxonomy: "us-gaap", concept: "RevenueFromContractWithCustomerExcludingAssessedTax" },
  { taxonomy: "us-gaap", concept: "Revenues" },
  { taxonomy: "us-gaap", concept: "RevenueFromContractWithCustomerIncludingAssessedTax" },
  { taxonomy: "us-gaap", concept: "SalesRevenueNet" },
  { taxonomy: "ifrs-full", concept: "Revenue" },
];

export type SecFact = { start?: string; end: string; val: number; accn: string; fy?: number; fp?: string; form: string; filed: string };
export type CompanyFacts = { cik?: number; entityName?: string; facts?: Record<string, Record<string, { units?: Record<string, SecFact[]> }>> };

export type ParsedYear = {
  fiscal_year: number; fiscal_year_start: string; fiscal_year_end: string;
  revenue_reported: number; currency_reported: string; form_type: string; filing_date: string;
  accession_number: string; taxonomy: string; xbrl_concept: string;
  review_status: "approved" | "needs_review"; review_reason: string | null;
  superseded: { accession_number: string; filing_date: string; revenue_reported: number; form_type: string }[];
};

export function normalizeCik(input: string | number): string | null {
  const s = String(input).trim().replace(/^CIK/i, "");
  if (!/^\d{1,10}$/.test(s)) return null;
  return s.padStart(10, "0");
}

const DAY = 86_400_000;
export function isAnnualPeriod(start: string | undefined, end: string): boolean {
  if (!start) return false;
  const d = (Date.parse(end) - Date.parse(start)) / DAY;
  return d >= 350 && d <= 380;
}

export function filingUrl(cik: string, accn: string): string {
  return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accn.replace(/-/g, "")}/`;
}

/** Extract one row per fiscal year (keyed by fiscal-year end date). Ambiguity → needs_review, never guessed. */
export function parseCompanyFacts(facts: CompanyFacts): ParsedYear[] {
  type Cand = SecFact & { taxonomy: string; concept: string; unit: string };
  const byEnd = new Map<string, Cand[]>();
  for (const { taxonomy, concept } of REVENUE_CONCEPTS) {
    const units = facts.facts?.[taxonomy]?.[concept]?.units ?? {};
    for (const [unit, rows] of Object.entries(units)) {
      if (!/^[A-Z]{3}$/.test(unit)) continue; // monetary ISO units only
      for (const r of rows) {
        if (!(ANNUAL_FORMS as readonly string[]).includes(r.form)) continue; // never 10-Q as annual
        if (!isAnnualPeriod(r.start, r.end) || !(r.val > 0)) continue;
        const list = byEnd.get(r.end) ?? [];
        list.push({ ...r, taxonomy, concept, unit });
        byEnd.set(r.end, list);
      }
    }
  }
  const out: ParsedYear[] = [];
  for (const [end, cands] of byEnd) {
    // Latest filing per concept is the current version (amendments win); earlier differing values kept as history.
    const latestByConcept = new Map<string, Cand>();
    for (const c of cands) {
      const k = `${c.taxonomy}:${c.concept}:${c.unit}`;
      const p = latestByConcept.get(k);
      if (!p || c.filed > p.filed || (c.filed === p.filed && c.form.endsWith("/A"))) latestByConcept.set(k, c);
    }
    const latest = [...latestByConcept.values()];
    const units = new Set(latest.map((c) => c.unit));
    const values = new Set(latest.map((c) => c.val));
    const pref = (c: Cand) => REVENUE_CONCEPTS.findIndex((x) => x.taxonomy === c.taxonomy && x.concept === c.concept);
    latest.sort((a, b) => pref(a) - pref(b));
    const chosen = latest[0]!;
    let reason: string | null = null;
    if (units.size > 1) reason = "multiple_currencies";
    else if (values.size > 1) reason = "multiple_revenue_concepts_disagree";
    const sameConcept = cands.filter((c) => c.taxonomy === chosen.taxonomy && c.concept === chosen.concept && c.unit === chosen.unit);
    const seen = new Set<string>();
    const superseded = sameConcept
      .filter((c) => c.accn !== chosen.accn && c.val !== chosen.val)
      .filter((c) => (seen.has(c.accn) ? false : (seen.add(c.accn), true)))
      .map((c) => ({ accession_number: c.accn, filing_date: c.filed, revenue_reported: c.val, form_type: c.form }));
    out.push({
      // 52/53-week years ending in the first days of January belong to the prior fiscal year.
      fiscal_year: Number(end.slice(0, 4)) - (end.slice(5, 7) === "01" && Number(end.slice(8, 10)) <= 7 ? 1 : 0), fiscal_year_start: chosen.start!, fiscal_year_end: end,
      revenue_reported: chosen.val, currency_reported: chosen.unit, form_type: chosen.form, filing_date: chosen.filed,
      accession_number: chosen.accn, taxonomy: chosen.taxonomy, xbrl_concept: chosen.concept,
      review_status: reason ? "needs_review" : "approved", review_reason: reason, superseded,
    });
  }
  // Two period ends in the same calendar year (fiscal-year change) → both need review.
  const counts = new Map<number, number>();
  out.forEach((y) => counts.set(y.fiscal_year, (counts.get(y.fiscal_year) ?? 0) + 1));
  for (const y of out) if ((counts.get(y.fiscal_year) ?? 0) > 1) { y.review_status = "needs_review"; y.review_reason = "fiscal_year_ambiguous"; }
  return out.sort((a, b) => a.fiscal_year_end.localeCompare(b.fiscal_year_end));
}

/** Deterministic growth in reported currency; null unless consecutive and comparable. */
export function growth(cur: { fiscal_year: number; revenue: number | null; currency: string | null; basis?: string },
  prev: { fiscal_year: number; revenue: number | null; currency: string | null; basis?: string } | null) {
  if (!prev || cur.revenue == null || prev.revenue == null || prev.fiscal_year !== cur.fiscal_year - 1) return { status: "unavailable" as const, pct: null };
  if (prev.currency !== cur.currency || (prev.basis ?? "consolidated") !== (cur.basis ?? "consolidated") || prev.revenue === 0) return { status: "non_comparable" as const, pct: null };
  return { status: "comparable" as const, pct: Math.round(((cur.revenue - prev.revenue) / prev.revenue) * 1000) / 10 };
}

/** Name matching for CIK *suggestions* only; an admin must confirm. */
export function normName(s: string) {
  return s.toLowerCase().replace(/[.,&']/g, " ").replace(/\b(inc|corp|corporation|co|ltd|plc|sa|s a|de c ?v|sab|holdings?|enterprises|the)\b/g, " ").replace(/\s+/g, " ").trim();
}
