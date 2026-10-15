// Deterministic checks for automatic verification/publication. No AI. Any problem sends the story to editorial review.
import { unsupportedClaims } from "./grounding";

export const stripHtml = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

export type VerifyInput = { title: string; dek: string | null; bodyHtml: string; evidence: string; primaryTier: string | null; primaryVerified: boolean; enhanced: boolean; selfNames?: string[]; fastTrack?: boolean; sourceHeadline?: string | null };

/** Plain text keeping headings, paragraphs and list items on separate lines. */
export const blockText = (h: string) => stripHtml(h.replace(/<\/?(h[1-6]|p|li|ul|ol|div|br|blockquote)\b[^>]*>/gi, " \u0000 ")).split(/\s*\u0000\s*/).map((l) => l.replace(/^#{1,6}\s+/, "")).filter(Boolean).join("\n");

const VERIFY_SECTION = /<h2>(To verify before publication|Pendiente de verificar|A verificar antes da publicação)<\/h2>\s*<ul>[\s\S]*?<\/ul>/;
/** Body without the writer's "To verify" list (fast track only; the list is kept in the audit log). */
export const withoutVerifySection = (h: string) => h.replace(VERIFY_SECTION, "").trim();
/** Source types that are first-party official (company or regulator), never wire/distribution services. */
export const FAST_TRACK_TYPES = new Set(["official_site", "newsroom", "regulator", "company_statement"]);
/** Fast track: verified first-party official source in the top two tiers with the full article saved. */
export const fastTrackEligible = (p: { tier: string | null; verification_status: string | null; source_type: string | null } | null, hasFullSource: boolean, lowRiskSecondary = false) =>
  !!p && p.verification_status === "verified" && hasFullSource && (
    (["tier_a", "tier_b"].includes(p.tier ?? "") && FAST_TRACK_TYPES.has(p.source_type ?? "")) ||
    // Low-risk story from a verified secondary media source: same sentence-by-sentence evidence check, no sensitive claims.
    (lowRiskSecondary && ["tier_c", "tier_d"].includes(p.tier ?? "") && p.source_type === "media"));
/** Claims that must never become MLMGlobe facts automatically. */
const SENSITIVE_CLAIMS = /\b(income|earn\w*|commissions?|get rich|cures?|treats?|clinically|heal(?!th\b)\w*|disease|guarantee\w*|best[- ]selling|number one|#1|lawsuit|court|fine[ds]?|penalt\w*|illegal)\b/i;

/** Company financial-reporting phrases ("earnings release", "Q3 earnings call", "earnings per share") are not participant
 *  income claims; only these exact phrases are removed before the sensitive check, every other "earn…" still needs an editor. */
const CORPORATE_EARNINGS = /\b(?:(?:quarterly|annual|(?:first|second|third|fourth)[- ]quarter|Q[1-4]|fiscal(?: year)?|20\d\d)\s+)*earnings\s+(?:release|call|report|results|date|webcast|conference call|per share)\b/gi;
/** Academic/award phrasing ("earned his Ph.D.", "earned a degree") is not an income claim. */
export const ACADEMIC_EARNED = /\bearn(?:ed|s)?\s+(?:(?:a|an|the|his|her|their)\s+)?(?:(?:bachelor'?s|master'?s|doctoral|undergraduate|graduate|law|medical)\s+)?(?:ph\.?\s?d\.?|doctorate|degree|diploma|bachelor'?s|master'?s|mba|certification|award|recognition|title|silver|gold|bronze|first place|top spot)\b/gi;
export const withoutCorporateEarnings = (t: string) => t.replace(CORPORATE_EARNINGS, " ").replace(ACADEMIC_EARNED, " ");
/** Legal/regulatory matters: on the fast track these always need an editor, whatever the wording. */
const LEGAL_MATTER = /\b(settle\w*|ftc|federal trade commission|attorneys? general|consent decree|injunction|investigat\w*|complaint|subpoena|cease and desist)\b/i;
const headNorm = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Returns the reasons the story cannot be verified automatically (empty = passes). */
export function autoVerificationProblems(i: VerifyInput): string[] {
  const out: string[] = [];
  const html = i.fastTrack ? withoutVerifySection(i.bodyHtml) : i.bodyHtml;
  const body = stripHtml(html);
  const all = `${i.title}\n${stripHtml(i.dek ?? "")}\n${blockText(html)}`;
  // Headline check: a title identical to the saved source headline is the source's own wording (no title-case name parsing).
  const titleIsSource = !!i.sourceHeadline && headNorm(i.title) === headNorm(i.sourceHeadline);
  const claimsText = titleIsSource ? `${stripHtml(i.dek ?? "")}\n${blockText(html)}` : all;
  if (/To verify before publication|Pendiente de verificar|A verificar antes da publicação/i.test(html)) out.push("open_verification_items");
  if (i.fastTrack && SENSITIVE_CLAIMS.test(withoutCorporateEarnings(all))) out.push("sensitive_claim_requires_editor");
  if (i.fastTrack && LEGAL_MATTER.test(all)) out.push("legal_matter_requires_editor");
  if (!i.primaryVerified) out.push("primary_source_unverified");
  if (i.enhanced && !["tier_a", "tier_b"].includes(i.primaryTier ?? "")) out.push("primary_not_tier_a_or_b");
  if (i.evidence.trim().length < 200) out.push("insufficient_stored_evidence");
  else for (const c of unsupportedClaims(claimsText, i.evidence, i.selfNames)) out.push(`unsupported ${c}`);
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
  const cue = /\b(said|says|stated|spokes\w*|responded|commented|in a statement|we (are|have|will|remain))\b/;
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
  const cue = l.match(/\b(said|says|stated|spokes\w*|responded|commented|in a statement|we (are|have|will|remain))\b/)?.[0] ?? "";
  return `it names "${name}" together with the speech cue "${cue}", so it may be a statement by the company; an editor must decide whether it is a company response and attribute it`;
}

/** Whether an official page mentions the matter (agency name) and so may contain a response that needs a human to extract. */
export function mentionsMatter(text: string, agencyTerms: string[]) {
  const l = text.toLowerCase();
  return agencyTerms.some((t) => t.length >= 3 && l.includes(t.toLowerCase()));
}
