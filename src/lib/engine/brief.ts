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
/** Freshness from the SOURCE publication date only: fresh ≤7d, recent 8–14d, stale >14d, unknown = no auto. */
export function freshness(published: string | null | undefined, now = Date.now()): "fresh" | "recent" | "stale" | "unknown" {
  const t = published ? Date.parse(published) : NaN;
  if (Number.isNaN(t) || t > now + DAY) return "unknown";
  const d = (now - t) / DAY;
  return d <= 7 ? "fresh" : d <= 14 ? "recent" : "stale";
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
