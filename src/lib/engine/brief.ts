// Deterministic News brief builder (zero AI). Builds a short, attributed factual brief from the saved source only.
// Never invents wording beyond fixed templates; returns null when the source has too few substantive facts (editor review).
import type { Draft } from "./grounding";
import { isSubstantiveFact } from "./evidence";

export const MIN_FACTS = 2;
const MAX_FACTS = 4;
const MAX_FACT_CHARS = 220;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const clean = (s: string) => s.replace(/\[\d+\]/g, " ").replace(/[\u2122\u00ae]/g, "").replace(/\s+/g, " ").trim();
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Source headline with whitespace/trademark cleanup only (used for comparison, never as the MLMGlobe title). */
export const briefHeadline = (h: string) => clean(h).replace(/\s*[|–-]\s*(press release|newsroom)$/i, "");

const norm = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Fixed, neutral action phrases keyed on the verified action in the source headline (no adjectives, no synonyms-for-evasion). */
const ACTIONS: [RegExp, string][] = [
  [/\bto (announce|report|release)\b.*\bresults\b/i, "sets date for financial results"],
  [/\b(raises?|raised|increases?|lifts?)\b.*\b(guidance|outlook)\b/i, "raises guidance"],
  [/\b(lowers?|lowered|cuts?|reduces?)\b.*\b(guidance|outlook)\b/i, "lowers guidance"],
  [/\b(reports?|reported|posts?)\b.*\brevenue\b/i, "reports revenue"],
  [/\b(reports?|reported|posts?)\b.*\bsales\b/i, "reports sales"],
  [/\b(reports?|reported|posts?)\b.*\bresults\b/i, "reports financial results"],
  [/\b(steps? down|retires?|resigns?|departs?|departure|succeeds?|successor)\b/i, "announces leadership change"],
  [/\b(appoints?|names?|named|promotes?|hires?)\b/i, "announces leadership appointment"],
  [/\b(acquires?|acquisition)\b/i, "announces acquisition"],
  [/\b(partners?|partnership)\b/i, "announces partnership"],
  [/\blaunch(es|ed)?\b/i, "announces product launch"],
  [/\b(enters?|entry)\b/i, "announces market entry"],
  [/\bopens?\b/i, "announces opening"],
  [/\bexpands?|expansion\b/i, "announces expansion"],
];
/** Original deterministic headline: [verified company] + [fixed action phrase]. Null = editor review (never the source headline). */
export function originalHeadline(sourceHeadline: string, subject: string | null) {
  const h = briefHeadline(sourceHeadline);
  const who = subject?.trim();
  if (!who || !norm(h).includes(norm(who))) return null;
  const a = ACTIONS.find(([re]) => re.test(h));
  if (!a) return null;
  const t = `${who} ${a[1]}`;
  return norm(t) === norm(h) ? null : t;
}

const BOILER = /\b(replay|webcast|conference call|dial[- ]in|forward[- ]looking|safe harbor|is a (leading|global)|about [A-Z]|for more information|visit|follow us|all rights reserved|cookie|privacy|subscribe|press contact|media contact|investor contact)\b/i;
const VALUE = /(\$|€|£|%|\b\d[\d,.]*\s*(million|billion|percent)\b|\b(revenue|sales|net income|guidance|appointed|named|launch|acquir|partner|expan|enter|market|opened|regulat|approved|increase|decrease|grew|declin)\w*)/gi;
/** Fact value score: concrete figures and business developments rank above boilerplate. Exported for tests. */
export function factScore(s: string) {
  if (BOILER.test(s)) return -1;
  return (s.match(VALUE) ?? []).length + (/\d/.test(s) ? 1 : 0);
}
/** 2–4 short substantive fact sentences from the source, best value first-picked, kept in source order. */
export function briefFacts(text: string, headline = "") {
  const seen = new Set<string>(); const cand: { s: string; i: number; v: number }[] = [];
  const h = clean(headline).toLowerCase();
  for (const raw of text.split(/\n+|(?<=[.!?])\s+(?=[A-Z])/)) {
    const s = clean(raw).replace(/^[-•*]\s+/, "");
    if (s.length < 40 || s.length > MAX_FACT_CHARS || !/[.!?]$/.test(s)) continue;
    if (/https?:|www\.|["\u201c\u201d]/i.test(s) || (h && s.toLowerCase() === h)) continue;
    if (!isSubstantiveFact(s)) continue;
    const k = s.toLowerCase(); if (seen.has(k)) continue; seen.add(k);
    cand.push({ s, i: cand.length, v: factScore(s) });
  }
  const good = cand.filter((c) => c.v >= 0);
  const pool = good.length >= MIN_FACTS ? good : cand;
  return [...pool].sort((a, b) => b.v - a.v || a.i - b.i).slice(0, MAX_FACTS).sort((a, b) => a.i - b.i).map((c) => c.s);
}

const DAY = 86400_000;
/** Freshness from the SOURCE publication date only (never ingestion date). Unknown date = no automatic News. */
export function freshness(published: string | null | undefined, now = Date.now(), maxDays = 7): "fresh" | "stale" | "unknown" {
  const t = published ? Date.parse(published) : NaN;
  if (Number.isNaN(t) || t > now + DAY) return "unknown";
  return (now - t) / DAY <= maxDays ? "fresh" : "stale";
}

export type EventType = "results_date" | "results" | "guidance" | "legal" | "ranking" | "compensation" | "closure" | "leadership" | "acquisition" | "partnership" | "launch" | "expansion" | "event" | "other";
/** Deterministic event type from the source headline (first match wins; risky types first). */
export function eventType(h: string): EventType {
  const t = h.toLowerCase();
  if (/\b(lawsuit|litigation|court|ftc|sec charges|attorney general|investigation|probe|settle\w*|complaint|fine[ds]?|penalt\w*|regulator\w*|ban(s|ned)?|cease)\b/.test(t)) return "legal";
  if (/\b(bankrupt\w*|insolven\w*|clos(e|es|ing|ure)|shut\w*|wind(s|ing)? down|layoffs?)\b|\bexit\w* (?:the )?(?:network marketing|direct selling)(?: model)?\b/.test(t)) return "closure";
  if (/\branking|ranked|top \d+|global 100\b/.test(t)) return "ranking";
  if (/\b(compensation plan|commission|payout|earnings? disclosure|income disclosure)\b/.test(t)) return "compensation";
  if (/\bto (announce|report|release|host)\b.*\b(results|earnings|call)\b|\b(conference call|webcast) (date|schedule)/.test(t)) return "results_date";
  if (/\b(guidance|outlook)\b/.test(t)) return "guidance";
  if (/\b(results|revenue|sales|earnings|quarter|fiscal|net income|profit)\b/.test(t.replace(/\b(?:election|survey|poll) results\b/g, ""))) return "results";
  if (/\b(?:named|recognized|honou?red)\b.*\b(?:workplaces?|award|winner|best|top)\b/.test(t)) return "event";
  if (/\b(appoint\w*|names?|named|promot\w*|hires?|ceo|chief|president|steps? down|retir\w*|resign\w*|successor)\b/.test(t)) return "leadership";
  if (/\b(acquir\w*|acquisition|merger|merges?|buys?|purchases?|sells?|sold)\b/.test(t)) return "acquisition";
  if (/\b(partner\w*|alliance|agreement|collaborat\w*)\b/.test(t)) return "partnership";
  if (/\blaunch\w*|introduc\w*|unveil\w*|debut\w*/.test(t)) return "launch";
  if (/\b(expan\w*|enters?|entry|opens?|opening)\b/.test(t)) return "expansion";
  if (/\b(convention|summit|conference|event|award\w*|recogni\w*|honou?r\w*|celebrat\w*|donat\w*|joins?)\b/.test(t)) return "event";
  return "other";
}
/** Freshness window: periodic financial information 30 days, everything else 7 days. */
export const freshnessDays = (t: EventType) => (["results", "results_date", "guidance"].includes(t) ? 30 : 7);
/** Types that always go to an editor (financial, compensation, rankings, legal/regulatory, closures). General industry news ("other") follows the low-risk rules and the sensitive-topic filter. */
export const REVIEW_TYPES = new Set<EventType>(["results", "results_date", "guidance", "legal", "ranking", "compensation", "closure"]);
/** Industry/regulation neutral cover for financial, regulatory and general industry news; corporate cover otherwise. */
/** Owned MLMGlobe category covers (no headline in the image; the page shows it). One per event family. */
export const CATEGORY_COVERS = {
  product: "a1b2c3d4-0000-4000-8000-000000000201", leadership: "a1b2c3d4-0000-4000-8000-000000000202",
  partnership: "a1b2c3d4-0000-4000-8000-000000000203", expansion: "a1b2c3d4-0000-4000-8000-000000000204",
  event: "a1b2c3d4-0000-4000-8000-000000000205", results: "a1b2c3d4-0000-4000-8000-000000000206",
  regulation: "a1b2c3d4-0000-4000-8000-000000000207", industry: "a1b2c3d4-0000-4000-8000-000000000208",
} as const;
export function coverFor(t: EventType): string {
  const m: Partial<Record<EventType, keyof typeof CATEGORY_COVERS>> = { launch: "product", leadership: "leadership", partnership: "partnership", acquisition: "partnership", expansion: "expansion", event: "event", results: "results", results_date: "results", guidance: "results", legal: "regulation", compensation: "regulation", closure: "regulation" };
  return CATEGORY_COVERS[m[t] ?? "industry"];
}
export const usesIndustryCover = (t: EventType) => ["results", "results_date", "guidance", "legal", "ranking", "compensation", "closure", "other"].includes(t);

const ORD: Record<string, string> = { first: "Q1", second: "Q2", third: "Q3", fourth: "Q4", "1st": "Q1", "2nd": "Q2", "3rd": "Q3", "4th": "Q4" };
/** Period (Q1–Q4 / full year) and year mentioned in a headline. */
export function eventPeriod(h: string) {
  const t = h.toLowerCase();
  const q = /\bq([1-4])\b/.exec(t)?.[1] ? `Q${/\bq([1-4])\b/.exec(t)![1]}` : ORD[/\b(first|second|third|fourth|1st|2nd|3rd|4th)[- ]quarter\b/.exec(t)?.[1] ?? ""] ?? (/\b(full[- ]year|fiscal year|annual)\b/.test(t) ? "FY" : "");
  const y = /\b(20\d\d)\b/.exec(t)?.[1] ?? "";
  return `${q}${y ? ` ${y}` : ""}`.trim();
}
/** Structured event key: company + event type + period/year. Different URLs/sources for the same event share it. */
export const eventKey = (companyId: string, headline: string) => `${companyId}|${eventType(headline)}|${eventPeriod(headline)}`;

/** Company/category alone does not identify a story. Compare the specific event subject too. */
export function sameStoryEvent(a: string, b: string, companyNames: string[] = []) {
  const type = eventType(a);
  if (type !== eventType(b)) return false;
  const periodA = eventPeriod(a), periodB = eventPeriod(b);
  if (periodA !== periodB) return false;
  if (["results", "results_date", "guidance"].includes(type))
    return /^(Q[1-4]|FY) 20\d{2}$/.test(periodA);
  const ignore = new Set("a an the of for in on to and with as its from by at is was has been company announces announced named names appoints opens launches expands recognized recognition honoured honored celebrates joins reports new top".split(" "));
  const company = new Set(companyNames.flatMap((name) => norm(name).split(" ")));
  const tokens = (headline: string) => new Set(norm(headline.split(/[,—–]/)[0] ?? headline).split(" ")
    .filter((token) => token.length > 1 && !ignore.has(token) && !company.has(token)));
  const left = tokens(a), right = tokens(b);
  const shared = [...left].filter((token) => right.has(token)).length;
  return shared >= 2 && shared / Math.min(left.size, right.size) >= 0.8 && shared / Math.max(left.size, right.size) >= 0.5;
}

/** Generic titles are never published automatically. */
export function isGenericTitle(t: string) {
  const s = norm(t);
  return s.split(" ").length < 5 || /\b(announces expansion|reports (financial )?results|sets date for (financial )?results|latest .*news|industry update|quarterly results announced|announces (product launch|partnership|acquisition|opening|market entry))$/.test(s);
}

/** Same company + same event: an identical template title within 14 days that also shares a fact sentence. */
export function isDuplicateEvent(title: string, facts: string[], prior: { title: string; body: string }[]) {
  const n = norm(title);
  return prior.some((p) => norm(p.title) === n && facts.some((f) => norm(p.body).includes(norm(f))));
}

/** Date phrase only when the day and year both appear in the source text. */
function datePhrase(published: string | null | undefined, text: string) {
  const d = published ? new Date(published) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  const day = String(d.getUTCDate()), year = String(d.getUTCFullYear());
  return new RegExp(`\\b${day}\\b`).test(text) && text.includes(year) ? `${MONTHS[d.getUTCMonth()]} ${day}, ${year}` : "";
}

export function buildBrief(i: { headline: string; label: string; subject: string | null; text: string; published?: string | null }): Draft | null {
  const title = originalHeadline(i.headline, i.subject);
  const facts = briefFacts(i.text, briefHeadline(i.headline));
  if (!title || facts.length < MIN_FACTS) return null;
  const who = i.subject?.trim() || i.label;
  const date = datePhrase(i.published, i.text);
  const lead = `${who} published this announcement${date ? ` on ${date}` : ""}, according to ${i.label}.`;
  return {
    title: title.slice(0, 200),
    dek: lead,
    body_paragraphs: [lead, "## Key facts from the announcement", ...facts, `Source: ${i.label}.`],
    seo_title: clip(title, 60),
    seo_description: clip(`${lead} ${facts[0]}`, 155),
    open_questions: [],
  };
}

/**
 * Pre-AI sufficiency (deterministic): identifiable protagonist + specific event + ≥2 distinct verifiable detail KINDS.
 * Figures are required only for financial results (with a period). Promotional adjectives never count; each kind counts once.
 */
export function sufficiency(text: string, headline: string, companyNames: string[] = []) {
  const t = text.replace(/\s+/g, " ");
  const all = `${headline} ${t}`;
  const has = (re: RegExp) => re.test(t);
  const protagonist = companyNames.some((n) => n.length > 2 && all.toLowerCase().includes(n.toLowerCase()))
    || /\b[A-Z][\w&.-]+(?: [A-Z][\w&.-]+)* (Inc|Corp|Corporation|LLC|Ltd|Limited|plc|AG|SA|AB|ASA|Group|Company)\b\.?/.test(all)
    || /\b[A-Z][a-z]+ [A-Z][a-z]+, (?:the company's |its )?(?:[A-Z][a-z]+ )*(CEO|Chief|President|Officer|Director|Founder|Chair)/.test(t);
  const type = eventType(headline);
  const financial = ["results", "results_date", "guidance"].includes(type);
  const event = type !== "other" || /ConsumerLab Seal of Approval/i.test(headline)
    || /\b(launch|launches|launched|debut|debuts|unveil|introduc|appoint|names|named|hire|promot|partner|alliance|collaborat|agreement|expan|enter|opens?|opening|event|convention|summit|tour|host|award|acquir|merger|announc|reports?|restructur|relocat|rebrand)/i.test(headline);
  const kinds = new Set<string>();
  if (/\b(19|20)\d{2}\b|\b(January|February|March|April|May|June|July|August|September|October|November|December)\b|\b(Q[1-4]|H[12]|first|second|third|fourth) (quarter|half)\b/i.test(t)) kinds.add("date_or_period");
  if (has(/(\$|€|£)\s?\d|\d+(\.\d+)?\s?%|\b\d[\d,.]*\s?(million|billion|thousand|units|countries|markets|members|distributors|consultants|employees|stores|products)\b/i)) kinds.add("figure");
  if (has(/[\u201c"][^\u201d"]{20,}[\u201d"][^.]{0,120}\b(said|says|stated|added|noted)\b|\b(said|says|stated)\b[^.]{0,80}[\u201c"][^\u201d"]{20,}[\u201d"]/)) kinds.add("attributed_statement");
  if (has(/\b[A-Z][a-z]+ [A-Z][a-z]+(?: [A-Z][a-z]+)?,? (?:the company's |its |as )?(?:new )?(?:[A-Z][a-z]+ )*(CEO|Chief|President|Officer|Director|Founder|Chair|Vice President|General Manager)\b/)) kinds.add("person_and_role");
  if (has(/\b(University|College|Association|Foundation|Institute|Federation|Council|Ministry|Hospital|Agency)\b/)) kinds.add("institution");
  if ((/\b(in|across|to|throughout) (the )?(United States|U\.S\.|Canada|Mexico|Brazil|Colombia|Peru|Chile|Argentina|Spain|Portugal|United Kingdom|U\.K\.|UK|Germany|France|Italy|Poland|Korea|Japan|China|Taiwan|India|Indonesia|Malaysia|Philippines|Thailand|Vietnam|Australia|Europe|Asia|Latin America|Africa|Middle East|Nordic|[A-Z][a-z]+, [A-Z][a-z]+)\b|\b(Korea|Korean|Korea-made)\b/).test(t)) kinds.add("market_or_location");
  // A named product/program: a multi-word Capitalized name beyond the protagonist (from the headline or text).
  const names = [...all.matchAll(/\b([A-Z][\w-]*(?: [A-Z][\w-]*){1,4})\b/g)].map((m) => m[1]!).filter((n) => !companyNames.some((c) => c && n.toLowerCase() === c.toLowerCase()) && !/^(The|This|Our|We|In|On|At|For|By|Read More|Daily News)\b/.test(n));
  if (names.some((n) => /(Edit|Collection|Program|Programme|Platform|Line|Series|Kit|System|Edition|Tour|Division|Initiative|Academy|Summit|Conference|Balm|Gel|Patches|Serum|Cream|Shake|Supplement|App)\b/.test(n))) kinds.add("named_product_or_program");
  if ((t.match(/ - [A-Z][^-]{15,}/g) ?? []).length >= 2 || /\b(featuring|includ(es|ing)|made with|contains?|consists? of)\b[^.]{10,}/i.test(t)) kinds.add("components_or_features");
  if (has(/\b(will (launch|open|begin|start|be available|expand|host|roll out)|plans? to|is expected to|scheduled (for|to))\b/i)) kinds.add("next_step");
  if (has(/\b(aims? to|goal (is|of)|designed to|in order to|to support|to help)\b/i)) kinds.add("stated_objective");
  const details = [...kinds];
  const reasons: string[] = [];
  if (!protagonist) reasons.push("no identifiable company, organization or named person with role");
  if (!event && !isLowRiskSecondary(type, all)) reasons.push("no specific event");
  if (details.length < 2) reasons.push("fewer than 2 verifiable details");
  if (financial && !(kinds.has("figure") && kinds.has("date_or_period"))) reasons.push("financial result without period and figure");
  return { ok: reasons.length === 0, protagonist, event, financial, details, reasons };
}

/** Low-risk categories a secondary media source (e.g. Direct Selling News) may auto-publish after every check passes. */
export const LOW_RISK_SECONDARY_TYPES = new Set<EventType>(["leadership", "partnership", "acquisition", "launch", "expansion", "event", "other"]);
const SENSITIVE_TOPIC = /\b(hormon\w*|therap\w*|medic\w*|clinic\w*|cellular health|stem cells?|disease|cure\w*|treat\w*|heal(?!th\b)\w*|income|earn(ings?|ed|s)?|commission\w*|compensation|lawsuit|court|regulat\w*|investigat\w*|closure|bankrupt\w*|safety|recall\w*)\b/i;
export function isLowRiskSecondary(type: EventType, text: string) {
  return LOW_RISK_SECONDARY_TYPES.has(type) && !SENSITIVE_TOPIC.test(text.replace(/\bearn(?:ed|s)? ConsumerLab Seal of Approval\b/gi, " ").replace(/\bearn(?:ed|s)?\s+(?:(?:a|an|the|his|her|their)\s+)?(?:\w+\s+)?(?:ph\.?\s?d\.?|doctorate|degree|diploma|mba|certification|award|recognition|silver|gold|bronze|first place|top spot)/gi, " "));
}
