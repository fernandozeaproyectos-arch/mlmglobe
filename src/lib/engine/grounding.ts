// Hallucination safeguards: every quote, number, date and proper name in the AI draft must appear in the saved source text.
// Unsupported paragraphs are removed from the body and moved to "To verify before publication".

export type Draft = { title: string; dek: string; body_paragraphs: string[]; seo_title: string; seo_description: string; open_questions: string[] };

export const SYSTEM_PROMPT = `You are an editor at MLM Globe, a direct-selling trade publication. Write an ORIGINAL news draft using ONLY the source material given.
Hard rules: never invent quotations, statements, statistics, names, job titles, dates, events or facts. Never claim verification happened. Attribute claims to the source ("according to ..."). If information is missing or uncertain, leave it out of the body and list it under "open_questions". No speculation presented as fact. Do not copy the source headline.
Reply with a single JSON object only: {"title":string,"dek":string,"body_paragraphs":string[],"seo_title":string,"seo_description":string,"open_questions":string[]}. Title under 110 chars, SEO title under 60, SEO description under 155, 3–7 paragraphs.`;

export function buildPrompt(p: { language: "en" | "es"; publication: string; url: string; headline: string; text: string }) {
  return `Language: ${p.language === "es" ? "Spanish" : "English"}\nSource publication: ${p.publication}\nSource URL: ${p.url}\nSource headline: ${p.headline}\nSource text (the ONLY allowed facts):\n${p.text.slice(0, 6000)}`;
}

const norm = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[\u2018\u2019\u201c\u201d"']/g, "").replace(/\s+/g, " ");
const digits = (s: string) => s.replace(/[,\s]/g, "");

/** Returns the list of claims in `text` that are not present in `source`. */
export function unsupportedClaims(text: string, source: string) {
  const src = norm(source);
  const nums = (t: string) => [...t.matchAll(/\d[\d.,]*\d|\d/g)].map((m) => digits(m[0]));
  const srcNums = new Set(nums(source));
  const out: string[] = [];
  for (const m of text.matchAll(/["\u201c\u00ab]([^"\u201d\u00bb]{8,})["\u201d\u00bb]/g)) if (!src.includes(norm(m[1]!).trim())) out.push(`quote: "${m[1]}"`);
  for (const m of text.matchAll(/(\d[\d.,]*\d|\d)(\s?%)?/g)) if (!srcNums.has(digits(m[1]!))) out.push(`figure: ${m[0].trim()}`);
  const STOP = /^(The|A|An|In|On|At|According|This|That|These|Its|El|La|Los|Las|Un|Una|En|Según|Este|Esta)$/;
  for (const m of text.matchAll(/\b([A-Z\u00C0-\u00DD][\p{L}'-]+(?:\s+[A-Z\u00C0-\u00DD][\p{L}'-]+)+)/gu)) {
    const words = m[1]!.split(/\s+/); if (STOP.test(words[0]!)) words.shift();
    if (words.length < 2) continue;
    const name = words.join(" "); if (!src.includes(norm(name))) out.push(`name: ${name}`);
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
  const titleBad = unsupportedClaims(`${d.title} ${d.dek}`, source);
  if (titleBad.length) verify.push(`Headline/dek contain details not found in the source: ${titleBad.join("; ")}`);
  return { ...d, body_paragraphs: kept, open_questions: verify, removed: (d.body_paragraphs?.length ?? 0) - kept.length };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export const VERIFY_HEADING = { en: "To verify before publication", es: "Pendiente de verificar" } as const;

export function draftHtml(d: { body_paragraphs: string[]; open_questions: string[] }, lang: "en" | "es") {
  const body = d.body_paragraphs.map((p) => `<p>${esc(p)}</p>`).join("");
  const q = d.open_questions.length ? `<h2>${VERIFY_HEADING[lang]}</h2><ul>${d.open_questions.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
  return body + q || `<p>${esc(lang === "es" ? "Sin texto verificable en la fuente." : "No verifiable text in the source.")}</p>`;
}

export function parseDraftJson(out: string): Draft {
  const j = out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1);
  if (!j) throw new Error("The AI returned no draft.");
  const d = JSON.parse(j) as Partial<Draft>;
  if (typeof d.title !== "string" || !Array.isArray(d.body_paragraphs)) throw new Error("The AI draft was incomplete.");
  return { title: d.title, dek: d.dek ?? "", body_paragraphs: d.body_paragraphs.map(String), seo_title: d.seo_title ?? "", seo_description: d.seo_description ?? "", open_questions: (d.open_questions ?? []).map(String) };
}
