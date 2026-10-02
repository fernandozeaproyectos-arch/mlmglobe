// Structured Sales Model Resolver (Step 4A) — deterministic rules only, no AI, no fetching here.
// NOT wired into any scheduler. Input: text of first-party pages already fetched by site-check's safe fetch.

export type SalesModelResult =
  | "NETWORK_MARKETING_CONFIRMED" | "MULTILEVEL_COMPENSATION_CONFIRMED" | "DIRECT_SELLING_CONFIRMED"
  | "DIRECT_SALES_OTHER" | "INSUFFICIENT_EVIDENCE" | "CONFLICTING_EVIDENCE" | "COMPANY_INACTIVE_OR_CHANGED";

export type Evidence = { url: string; kind: string; rule: string; excerpt: string };

/** Likely first-party page paths/link words (multilingual). Links are discovered from the homepage; max 5 pages. */
export const PAGE_HINTS = /(opportunit|oportunidad|oportunidade|business|negocio|compensat|compensa[cç]|plan-de-|income-disclosure|policies|politicas|pol[ií]ticas|distribut|distribuid|consultant|consultor|join|[uú]nete|afiliad|empreendedor|incomes?)/i;
export const MAX_EXTRA_PAGES = 5;

const RULES: { result: SalesModelResult; rule: string; re: RegExp }[] = [
  { result: "MULTILEVEL_COMPENSATION_CONFIRMED", rule: "downline_commission", re: /\b(commissions?|bonus(es)?|comisi[oó]n(es)?|bonos?)\b[^.]{0,80}\b(downline|organi[sz]ation|organizaci[oó]n|team|equipo|generations?|generaci[oó]n(es)?|levels?|niveles?)\b/i },
  { result: "MULTILEVEL_COMPENSATION_CONFIRMED", rule: "sponsored_distributors", re: /\b(personally sponsored|patrocinad[oa]s? personalmente|sponsored (distributors|members))\b/i },
  { result: "NETWORK_MARKETING_CONFIRMED", rule: "network_marketing_term", re: /\b(network marketing|multi-?level marketing|mercadeo en red|marketing multinivel|multinivel|marketing de rede)\b/i },
  { result: "DIRECT_SELLING_CONFIRMED", rule: "independent_sellers", re: /\b(independent (distributors?|representatives?|consultants?|business owners?)|distribuidor(es)? independientes?|consultor(a|es|as)? independientes?|vendedor(es)? independientes?)\b/i },
];
const INACTIVE = /\b(we have (closed|ceased)|ceased operations|no longer (accepting|operating)|cierre de operaciones|ha cerrado)\b/i;

/** Classify captured first-party page texts. Referral/affiliate/ambassador wording alone never qualifies (no rule matches it). */
export function classifySalesModel(pages: { url: string; kind: string; text: string }[]): { result: SalesModelResult; evidence: Evidence[] } {
  const ev: Evidence[] = [];
  for (const p of pages) {
    const t = p.text.replace(/\s+/g, " ");
    const inact = t.match(INACTIVE);
    if (inact) ev.push({ url: p.url, kind: p.kind, rule: "inactive", excerpt: around(t, inact.index ?? 0) });
    for (const r of RULES) { const m = t.match(r.re); if (m) ev.push({ url: p.url, kind: p.kind, rule: r.rule, excerpt: around(t, m.index ?? 0) }); }
  }
  const has = (rule: string) => ev.some((e) => e.rule === rule);
  if (has("inactive")) return { result: ev.some((e) => e.rule !== "inactive") ? "CONFLICTING_EVIDENCE" : "COMPANY_INACTIVE_OR_CHANGED", evidence: ev };
  if (has("downline_commission") || has("sponsored_distributors")) return { result: "MULTILEVEL_COMPENSATION_CONFIRMED", evidence: ev };
  if (has("network_marketing_term")) return { result: "NETWORK_MARKETING_CONFIRMED", evidence: ev };
  if (has("independent_sellers")) return { result: "DIRECT_SELLING_CONFIRMED", evidence: ev };
  return { result: "INSUFFICIENT_EVIDENCE", evidence: ev };
}

function around(t: string, i: number) { return t.slice(Math.max(0, i - 80), i + 160).trim(); }
