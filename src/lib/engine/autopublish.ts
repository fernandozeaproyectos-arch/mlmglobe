// Deterministic checks for automatic verification/publication. No AI. Any problem sends the story to editorial review.
import { unsupportedClaims } from "./grounding";

export const stripHtml = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

export type VerifyInput = { title: string; dek: string | null; bodyHtml: string; evidence: string; primaryTier: string | null; primaryVerified: boolean; enhanced: boolean; selfNames?: string[] };

/** Plain text keeping headings, paragraphs and list items on separate lines. */
export const blockText = (h: string) => stripHtml(h.replace(/<\/?(h[1-6]|p|li|ul|ol|div|br|blockquote)\b[^>]*>/gi, " \u0000 ")).split(/\s*\u0000\s*/).map((l) => l.replace(/^#{1,6}\s+/, "")).filter(Boolean).join("\n");

/** Returns the reasons the story cannot be verified automatically (empty = passes). */
export function autoVerificationProblems(i: VerifyInput): string[] {
  const out: string[] = [];
  const body = stripHtml(i.bodyHtml);
  const all = `${i.title}\n${stripHtml(i.dek ?? "")}\n${blockText(i.bodyHtml)}`;
  if (/To verify before publication|Pendiente de verificar|A verificar antes da publicação/i.test(i.bodyHtml)) out.push("open_verification_items");
  if (!i.primaryVerified) out.push("primary_source_unverified");
  if (i.enhanced && !["tier_a", "tier_b"].includes(i.primaryTier ?? "")) out.push("primary_not_tier_a_or_b");
  if (i.evidence.trim().length < 200) out.push("insufficient_stored_evidence");
  else for (const c of unsupportedClaims(all, i.evidence, i.selfNames)) out.push(`unsupported ${c}`);
  if (/\b(settle|settlement|order|judgment|complaint|lawsuit|consent decree)\b/i.test(all)
      && !/\b(proposed|alleg\w*|complaint|final|entered|approved|pending|filed)\b/i.test(all)) out.push("unclear_legal_status");
  if (/\b(deceptive|fraud\w*|violat\w*|illegal|misled|misleading|scheme)\b/i.test(body)
      && !/\b(alleg\w*|according to|accus\w*|the complaint|charged|claims?)\b/i.test(body)) out.push("unattributed_allegation");
  return out;
}

/** Sentences in official-domain text that look like the company speaking. */
export function findCompanyStatement(text: string, companyNames: string[]): string | null {
  const names = companyNames.map((n) => n.toLowerCase()).filter((n) => n.length >= 3);
  // Speech cues only: a noun like "income disclosure statement" is a document, not the company speaking.
  const cue = /\b(said|says|stated|spokes\w*|responded|commented|in a statement|told|we (are|have|will|remain))\b/;
  for (const s of text.split(/(?<=[.!?])\s+/)) {
    const l = s.toLowerCase();
    if (!(names.some((n) => l.includes(n)) && cue.test(l))) continue;
    // A company named only inside someone else's quotation ("... Amway ...," said an FTC official) is not the company speaking.
    const outside = l.replace(/["\u201c][^"\u201d]*["\u201d]/g, " ");
    if (outside !== l && !(names.some((n) => outside.includes(n)) && cue.test(outside))) continue;
    return s.trim().slice(0, 600);
  }
  return null;
}

/** Why a sentence looks like the company speaking (company name + speech cue), for the editor. */
export function explainCompanyStatement(sentence: string, companyNames: string[]) {
  const l = sentence.toLowerCase();
  const name = companyNames.find((n) => n.length >= 3 && l.includes(n.toLowerCase())) ?? "";
  const cue = l.match(/\b(said|says|stated|spokes\w*|responded|commented|in a statement|told|we (are|have|will|remain))\b/)?.[0] ?? "";
  return `it names "${name}" together with the speech cue "${cue}", so it may be a statement by the company; an editor must decide whether it is a company response and attribute it`;
}

/** Whether an official page mentions the matter (agency name) and so may contain a response that needs a human to extract. */
export function mentionsMatter(text: string, agencyTerms: string[]) {
  const l = text.toLowerCase();
  return agencyTerms.some((t) => t.length >= 3 && l.includes(t.toLowerCase()));
}
