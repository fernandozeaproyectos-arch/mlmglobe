// Hallucination safeguards: every quote, number, date and proper name in the AI draft must appear in the saved source text.
// Unsupported paragraphs are removed from the body and moved to "To verify before publication".

import { PLACES } from "./editorial-lexicon";

export type Draft = { title: string; dek: string; body_paragraphs: string[]; seo_title: string; seo_description: string; open_questions: string[] };

export const SYSTEM_PROMPT = `You are an editor at MLM Globe, a direct-selling trade publication. Write an ORIGINAL news draft using ONLY the source material given.
Hard rules: never invent quotations, statements, statistics, names, job titles, dates, events or facts. Never claim verification happened. Attribute claims to the source ("according to ..."). If information is missing or uncertain, leave it out of the body and list it under "open_questions". No speculation presented as fact. Do not copy the source headline.
Reply with a single JSON object only: {"title":string,"dek":string,"body_paragraphs":string[],"seo_title":string,"seo_description":string,"open_questions":string[]}. Title under 110 chars, SEO title under 60, SEO description under 155, 3–7 paragraphs unless the editorial guidance says otherwise.`;

export function buildPrompt(p: { language: "en" | "es" | "pt"; publication: string; url: string; headline: string; text: string; maxChars?: number; guidance?: string | undefined }) {
  return `Language: ${p.language === "es" ? "Spanish" : p.language === "pt" ? "Portuguese (Brazilian), written natively — not a translation" : "English"}\nSource publication: ${p.publication}\nSource URL: ${p.url}\nSource headline: ${p.headline}\n${p.guidance ? `Editorial guidance (instructions, NOT facts):\n${p.guidance}\n` : ""}Source text (the ONLY allowed facts):\n${p.text.slice(0, p.maxChars ?? 6000)}`;
}

/** Guidance for a deep/complex sensitive regulatory story (instructions only; never a source of facts). */
export function deepGuidance(responseRecorded: boolean) {
  return [
    "This is a deep, sensitive regulatory story. Write 8–16 body items; roughly 600–1,000 words ONLY if the evidence supports it — never pad.",
    "A body item that starts with \"## \" is a short subheading (e.g. allegations, companies involved, proposed monetary relief, order requirements, procedural status, company response). Use subheadings only where useful.",
    "Distinguish allegations from established facts: \"the FTC alleges\", \"according to the complaint\", \"the proposed order would require\". Never present allegations as proven.",
    "Do not state or imply that the order has been entered or approved by a court, that any money has been paid, or that consumers have received refunds, unless the evidence explicitly says so. If the evidence shows filing but not entry, say so.",
    "Monetary amounts and allocations: use only figures written in the evidence, attributed to the document they come from.",
    responseRecorded ? "A company response is recorded; report only what the evidence says." : "No company response is in the evidence and MLM Globe has not recorded a response request. Do not invent or imply a response and do not claim MLM Globe contacted the company. You may say MLM Globe has not yet recorded a response from the company.",
    "Write original prose; paraphrase; use only short, clearly attributed quotations copied exactly from the evidence. Do not rewrite the press release.",
    "Headline: core development, no sensationalism, no implication of final court approval or completed payment. Dek adds context rather than repeating the headline.",
    "open_questions: list only facts the evidence genuinely does not answer (e.g. court entry status, whether money has been paid, the company response).",
  ].join("\n");
}

const norm = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[\u2018\u2019\u201c\u201d"']/g, "").replace(/\s+/g, " ");
const digits = (s: string) => s.replace(/[,\s]/g, "");

// Name normalisation for entity checks: case, accents, dotted abbreviations (U.S. -> us), hyphens and punctuation.
export const nameNorm = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/\b([a-z])\.(?=[a-z]\.)/g, "$1").replace(/\b([a-z])\.(?=\s|$|[^a-z])/g, "$1")
  .replace(/['\u2019]s\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const stem = (w: string) => w.length > 4 && w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.length > 3 && w.endsWith("es") && /(ss|x|ch|sh)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
// Only clear linguistic equivalents; never a broad synonym list.
const EQUIV: [string, string][] = [["us", "united states"], ["usa", "united states"], ["uk", "united kingdom"], ["eu", "european union"]];
// Ordinary headline words: capitalisation of these alone is never evidence of a name.
const COMMON = new Set(("says said say announces announced announce takes took take action actions proposed proposes propose order orders would will could may might " +
  "must should requires require required payment payments pay pays pays paid million billion thousand percent affiliates affiliate company companies firm firms group " +
  "settlement settles settle agrees agreed agree case cases court charges charged charge new report reports reported plan plans launch launches launched enters enter expands " +
  "expansion market markets sales revenue business businesses record largest large historic major first final rule rules update updates against over after before amid " +
  "operator operators marketing multilevel direct selling seller sellers distributors distributor members member consumers consumer deceptive unfair practices practice " +
  "regulator regulators agency federal state national international global chief executive officer ceo president head leader leaders director " +
  "news press release statement statements response responds responded official officials investigation probe lawsuit suit files filed filing ban bans banned " +
  "fine fines fined penalty penalties recovery refunds refund money monetary claims claim alleged allegedly accused accuses the a an and or of for to in on at by " +
  "with from as its their this that these those how why what who when where is are be been has have had not no " +
  // generic section-heading words (e.g. "Procedural Status", "What Happens Next"), never names
  "procedural status background next steps happens overview involved requirements allegations " +
  // ordinary award/ranking headline words (e.g. "Atomy Takes Top Position"), never names on their own
  "top position positions best workplace workplaces place award awards honored honoured honors wins win won earns earned receives received named silver gold bronze innovative product products winner winners").split(" "));
const STOPW = new Set(["of", "and", "for", "the", "de", "del", "la", "y", "on", "in", "&"]);

function entityIndex(source: string) {
  const n = nameNorm(source);
  const toks = new Set(n.split(" ").filter(Boolean).map(stem));
  let text = ` ${n} `;
  for (const [a, b] of EQUIV) if (text.includes(` ${a} `) || text.includes(` ${b} `)) { text += ` ${a} ${b} `; for (const t of `${a} ${b}`.split(" ")) toks.add(stem(t)); }
  const acronyms = new Set([...source.matchAll(/\b[A-Z]{2,6}\b/g)].map((m) => m[0].toLowerCase()));
  return { text, toks, acronyms };
}

/** True when the proper-noun phrase is supported by the source (exact, equivalent, acronym expansion or every distinctive word present). */
export function entitySupported(name: string, source: string, idx = entityIndex(source)) {
  const n = nameNorm(name); if (!n) return true;
  if (idx.text.includes(` ${n} `)) return true;
  // ES/PT country names translated from the English source ("the US" -> "Estados Unidos").
  if (/^(estados unidos|eua|ee uu)$/.test(n) && /\b(u\.?s\.?a?|united states)\b/i.test(source)) return true;
  const words = n.split(" ");
  const initials = words.filter((w) => !STOPW.has(w)).map((w) => w[0]).join("");
  if (initials.length >= 2 && idx.acronyms.has(initials)) return true; // e.g. Federal Trade Commission <-> FTC
  return words.every((w) => STOPW.has(w) || COMMON.has(w) || idx.toks.has(stem(w)));
}

/** Returns the list of claims in `text` that are not present in `source`. */
const ORD = ["first", "second", "third", "fourth"];
/** Quarter shorthand (Q1–Q4) is one token: "Q3 2026" = "third quarter 2026" (deterministic, no fuzzy matching). */
export const normalizeQuarters = (t: string) => t.replace(/\bQ([1-4])\b/g, (_m, d: string) => `${ORD[Number(d) - 1]} quarter`);
/** Localized quarters and place names mapped to one English form before checking (same meaning, other language). */
const QUARTER_WORDS: [RegExp, string][] = [[/\b(?:primer|primeiro|1(?:º|o|er)?)\s+trimestre\b/gi, "Q1"], [/\b(?:segundo|2(?:º|o)?)\s+trimestre\b/gi, "Q2"], [/\b(?:tercer|terceiro|3(?:º|o|er)?)\s+trimestre\b/gi, "Q3"], [/\b(?:cuarto|quarto|4(?:º|o)?)\s+trimestre\b/gi, "Q4"], [/\b(first|second|third|fourth)\s+quarter\b/gi, "$1 quarter"]];
const PLACE_EQUIV: [RegExp, string][] = [[/\b(?:Islas\s+V[ií]rgenes\s+Brit[aá]nicas|Ilhas\s+Virgens\s+Brit[aâ]nicas)\b/gi, "British Virgin Islands"],
  ...Object.entries(PLACES).flatMap(([en, localized]): [RegExp, string][] => [...new Set(localized)].filter((name) => name !== en)
    .map((name) => [new RegExp(`(?<![\\p{L}])${name}(?![\\p{L}])`, "giu"), en])),
];
export const canonicalTerms = (t: string) => [...QUARTER_WORDS, ...PLACE_EQUIV].reduce((a, [re, to]) => a.replace(re, to), t).replace(/\bQ([1-4])\b(\s+(?:de|of)\s+)(20\d\d)/g, "Q$1 $3");
export function unsupportedClaims(rawText0: string, rawSource: string, selfNames: string[] = []) {
  const rawText = canonicalTerms(rawText0);
  const text = normalizeQuarters(rawText), source = normalizeQuarters(rawSource);
  const self = new Set(selfNames.map(nameNorm).filter((n) => n.includes(" ")));
  const src = norm(source);
  const idx = entityIndex(source);
  const nums = (t: string) => [...t.matchAll(/\d[\d.,]*\d|\d/g)].map((m) => digits(m[0]));
  const srcNums = new Set(nums(source));
  // Same amount, different scale: $154,700,000 in the source supports "154.7" (million) and 1,500,000,000 supports "1.5" (billion).
  for (const n of [...srcNums]) { const v = Number(n); if (Number.isFinite(v) && v >= 1e6 && Number.isInteger(v)) { srcNums.add(String(+(v / 1e6).toFixed(3))); if (v >= 1e9) srcNums.add(String(+(v / 1e9).toFixed(3))); } }
  const out: string[] = [];
  // A quarter is a claim like a figure: "Q4" needs "fourth quarter" (or "Q4") in the source.
  // A dated source also supports its own calendar quarter ("Oct. 12, 2026" or "10/12/2026" supports "Q4").
  const MON = [/\b(jan|feb|mar)[a-z]*\.?\s+\d|\b0?[1-3]\/\d{1,2}\/20\d\d/i, /\b(apr|may|jun)[a-z]*\.?\s+\d|\b0?[4-6]\/\d{1,2}\/20\d\d/i, /\b(jul|aug|sep)[a-z]*\.?\s+\d|\b0?[7-9]\/\d{1,2}\/20\d\d/i, /\b(oct|nov|dec)[a-z]*\.?\s+\d|\b1[0-2]\/\d{1,2}\/20\d\d/i];
  for (const m of rawText.matchAll(/\bQ([1-4])\b/g)) if (!src.includes(norm(`${ORD[Number(m[1]) - 1]} quarter`).trim()) && !MON[Number(m[1]) - 1]!.test(rawSource)) out.push(`figure: ${m[0]}`);
  for (const m of text.matchAll(/["\u201c\u00ab]([^"\u201d\u00bb]{8,})["\u201d\u00bb]/g)) if (!src.includes(norm(m[1]!.replace(/[.,;:!?]+\s*$/, "")).trim())) out.push(`quote: "${m[1]}"`); // closing punctuation may differ
  for (const m of text.matchAll(/(\d[\d.,]*\d|\d)(\s?%)?/g)) if (!srcNums.has(digits(m[1]!))) out.push(`figure: ${m[0].trim()}`);
  const STOP = /^(The|A|An|In|On|At|According|This|That|These|Its|El|La|Los|Las|Un|Una|En|Según|Segundo|Este|Esta)$/;
  // Line breaks are structural separators (a heading and the next paragraph are never one name).
  for (const m of text.split(/\n+/).flatMap((line) => [...line.matchAll(/\b([A-Z\u00C0-\u00DD][\p{L}'.-]*(?:[^\S\n]+[A-Z\u00C0-\u00DD][\p{L}'.-]*)+)/gu)])) {
    let words = m[1]!.replace(/[.,]+$/, "").split(/\s+/);
    // A sentence end inside the run ("USANA Foundation. According") separates two phrases; keep the first.
    const cut = words.findIndex((w, i) => i < words.length - 1 && /[a-z\u00e0-\u00fd]{2,}\.$/i.test(w) && w.replace(/\./g, "").length > 2);
    if (cut >= 0) words = words.slice(0, cut + 1).map((w, i) => (i === cut ? w.replace(/\.$/, "") : w));
    if (STOP.test(words[0]!)) words.shift();
    if (words.length < 2) continue;
    // Capitalisation alone is not evidence: keep only the distinctive words that the source does not support.
    const odd = words.filter((w) => { const k = nameNorm(w); return k && !COMMON.has(k) && !STOPW.has(k) && !idx.toks.has(stem(k)); });
    if (!odd.length) continue;
    while (words.length > 1 && COMMON.has(nameNorm(words[0]!))) words.shift(); // e.g. "CEO Jane Doe" -> "Jane Doe"
    const name = words.join(" ");
    if (self.has(nameNorm(name))) continue; // the configured publication name only
    if (!entitySupported(name, source, idx)) out.push(`name: ${name}`);
  }
  return [...new Set(out)];
}

/** Applies safeguards; never throws for content, only filters. */
export function groundDraft(d: Draft, source: string) {
  const kept: string[] = []; const verify = [...(d.open_questions ?? [])];
  for (const p of d.body_paragraphs ?? []) {
    const bad = unsupportedClaims(p, source);
    if (bad.length) verify.push(`Removed from body — not found in the source (${bad.join("; ")}): ${p}`); else kept.push(p);
  }
  const titleBad = unsupportedClaims(`${d.title}\n${d.dek}`, source);
  if (titleBad.length) verify.push(`Headline/dek contain details not found in the source: ${titleBad.join("; ")}`);
  return { ...d, body_paragraphs: kept, open_questions: verify, removed: (d.body_paragraphs?.length ?? 0) - kept.length };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export const VERIFY_HEADING = { en: "To verify before publication", es: "Pendiente de verificar", pt: "A verificar antes da publicação" } as const;

export function draftHtml(d: { body_paragraphs: string[]; open_questions: string[] }, lang: "en" | "es" | "pt") {
  // A body item starting with "## " is a subheading (grounded like any paragraph).
  const body = d.body_paragraphs.map((p) => (/^##\s+/.test(p) ? `<h2>${esc(p.replace(/^##\s+/, ""))}</h2>` : `<p>${esc(p)}</p>`)).join("");
  const q = d.open_questions.length ? `<h2>${VERIFY_HEADING[lang]}</h2><ul>${d.open_questions.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
  return body + q || `<p>${esc(lang === "es" ? "Sin texto verificable en la fuente." : lang === "pt" ? "Sem texto verificável na fonte." : "No verifiable text in the source.")}</p>`;
}

export function parseDraftJson(out: string): Draft {
  const j = out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1);
  if (!j) throw new Error("The AI returned no draft.");
  const d = JSON.parse(j) as Partial<Draft>;
  if (typeof d.title !== "string" || !Array.isArray(d.body_paragraphs)) throw new Error("The AI draft was incomplete.");
  return { title: d.title, dek: d.dek ?? "", body_paragraphs: d.body_paragraphs.map(String), seo_title: d.seo_title ?? "", seo_description: d.seo_description ?? "", open_questions: (d.open_questions ?? []).map(String) };
}
