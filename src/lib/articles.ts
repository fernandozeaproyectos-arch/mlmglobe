import DOMPurify from "dompurify";
import type { Database } from "@/integrations/supabase/types";
import type { Role } from "@/lib/admin-access";

type E = Database["public"]["Enums"];
export type Article = Database["public"]["Tables"]["articles"]["Row"];
export type ArticleState = E["article_state"];
export type SourceRole = E["source_role"];
export type SourceTier = E["source_tier"];
export type Format = E["article_format"];
export type Nature = E["article_nature"];
export type PartnerType = E["partner_type"];
export type ResponseStatus = E["response_status"];

export const FORMATS: Format[] = ["brief", "news", "analysis", "interview", "profile", "release"];
export const PARTNER_TYPES: PartnerType[] = ["sponsored_article", "sponsored_interview", "press_release_distribution", "company_profile", "event_coverage"];
export const NON_PRIMARY_ROLES: SourceRole[] = ["attribution", "supporting", "document", "statement", "data", "background"];
export const RESPONSE_STATUSES: ResponseStatus[] = ["requested", "received", "declined", "no_response"];
/** Person types treated as response subjects (executive, leader or distributor). */
export const RESPONSE_PERSON_TYPES = ["executive", "founder", "field_leader", "distributor"];

/** Mirrors public.article_transition_allowed. The database remains authoritative. */
export const TRANSITIONS: Record<ArticleState, ArticleState[]> = {
  draft: ["pending_verification", "in_review", "retired"],
  pending_verification: ["draft", "in_review", "retired"],
  in_review: ["draft", "pending_verification", "pending_translation", "scheduled", "published", "retired"],
  pending_translation: ["in_review", "scheduled", "published", "retired"],
  scheduled: ["in_review", "published", "retired"],
  published: ["corrected", "retired"],
  corrected: ["retired"],
  retired: [],
};
const LIMITED_STATES: ArticleState[] = ["draft", "pending_verification", "in_review"];

export const canPublish = (r: Role | null | undefined) => r === "admin" || r === "editor";
/** States a role may move an article into (UI mirror of RLS). */
export function allowedTargets(role: Role | null | undefined, from: ArticleState): ArticleState[] {
  const all = TRANSITIONS[from] ?? [];
  if (canPublish(role)) return all;
  if (role === "translator") return all.filter((s) => ["draft", "in_review"].includes(s));
  return all.filter((s) => LIMITED_STATES.includes(s));
}

export function slugify(s: string) {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
}

/** Client-side mirror of public.normalize_headline, used only for live hints. */
export function normalizeHeadline(s: string | null | undefined) {
  return (s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
}

/** Allow-list sanitizer. The database strips comments again and rejects unsafe markup. */
export function sanitizeBody(html: string) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ["p", "h2", "h3", "strong", "b", "em", "i", "a", "ul", "ol", "li", "blockquote", "br"],
    ALLOWED_ATTR: ["href"],
    ALLOWED_URI_REGEXP: /^https?:\/\//i,
  }).trim();
}

/** Exact database message; never a generic replacement. */
export function dbMessage(e: unknown): string {
  if (!e) return "";
  if (typeof e === "object" && e && "message" in e) {
    const x = e as { message: string; details?: string | null; hint?: string | null; code?: string };
    return [x.message, x.details, x.hint].filter(Boolean).join(" — ") + (x.code ? ` (${x.code})` : "");
  }
  return String(e);
}
export async function must<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<NonNullable<T>> {
  const { data, error } = await p;
  if (error) throw new Error(dbMessage(error));
  return data as NonNullable<T>;
}

export const BLOCKER_TEXT: Record<string, string> = {
  article_not_found: "Article not found.",
  author_inactive: "Choose an active author.",
  empty_body: "The body is empty.",
  exactly_one_primary_source: "Attach exactly one primary source.",
  primary_source_mismatch: "The primary source is out of sync with the attached sources.",
  primary_source_unverified: "The primary source is not verified.",
  primary_source_tier: "The primary source must be tier A, B, C or D.",
  no_subject: "Link at least one company, person, country or active public topic.",
  featured_image_alt_missing: "The featured image needs alt text in the article language.",
  analysis_requires_custom_image: "Analysis articles need a custom featured image with alt text.",
  no_fallback_image: "No image resolves: add a featured image or a topic/site fallback.",
  tier_e_attached: "A tier E source is attached. Tier E is a lead only and cannot be cited.",
  rejected_public_citation: "A publicly cited source was rejected in verification.",
  tier_d_citation_incomplete: "A tier D source needs its publication name and headline for the public citation.",
  headline_not_original: "The headline copies a tier D source headline. Write an original headline.",
  tier_d_requires_public_citation_role: "On a routine article a tier D source must be primary or attribution (public citation).",
  enhanced_risk_required: "A forcing trigger applies: editorial risk must be enhanced.",
  enhanced_tier_d_only_attribution_or_supporting: "On an enhanced article a tier D source may only be attribution or supporting.",
  enhanced_requires_pending_verification: "Enhanced articles must pass through pending verification first.",
  enhanced_primary_must_be_tier_a_or_b: "Enhanced articles need an original tier A or B primary source.",
  enhanced_requires_response_subject: "Enhanced: mark at least one attached company or person as response required.",
  missing_response_record: "Every subject marked response required needs a recorded response request.",
  response_pending: "A response request is still open: record the reply, a refusal, or no response (after 48 hours or with an editor override).",
  verification_not_completed: "Sensitive stories need an explicit VERIFICATION COMPLETED sign-off by an editor or admin.",
  verification_invalidated: "The verification sign-off was invalidated by a later change to the headline, summary, body or main source. Verify again.",
  featured_image_rights_not_confirmed: "The featured image's rights are not confirmed (must be owned, licensed, or a confirmed official press asset).",
  featured_image_source_missing: "The featured image needs its source recorded.",
  featured_image_credit_missing: "The featured image needs a credit/photographer.",
  featured_image_missing: "The featured image record no longer exists.",
  enhanced_requires_independent_source_or_tier_a_primary: "Enhanced: add an independent verified tier A–C source, or use a tier A primary.",
};
export const ADVISORY_TEXT: Record<string, string> = {
  custom_image_recommended: "Consider adding a custom image. The topic fallback image will be used.",
  dek_missing: "Consider adding a dek.",
  translation_missing: "Consider adding a translation.",
  additional_context_source_recommended: "Consider adding independent context.",
  country_link_optional: "Optional: link a country.",
  company_link_optional: "Optional: link a company.",
  person_link_optional: "Optional: link a person.",
};
export const FORCING_TEXT: Record<string, string> = {
  regulator_court_or_filing_source: "A regulator, court or securities filing source is attached.",
  signal_requires_legal_review: "The originating monitoring signal required legal review.",
};
export const tierLabel = (t: string) => t.replace("tier_", "Tier ").toUpperCase().replace("TIER ", "Tier ");
