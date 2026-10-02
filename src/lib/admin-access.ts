import type { Database } from "@/integrations/supabase/types";

export type Role = Database["public"]["Enums"]["user_role"];
export type Desk = Database["public"]["Enums"]["editorial_desk"];
export type Profile = Database["public"]["Tables"]["profiles"]["Row"];

export const ALL_ROLES: Role[] = ["admin", "editor", "author", "reviewer", "translator", "commercial"];
export const ALL_DESKS: Desk[] = ["direction", "global_monitoring", "latam", "asia_pacific", "legal_compliance"];

export type SectionKey =
  | "articles" | "companies" | "markets" | "people" | "sources" | "watchlist" | "monitoring" | "review" | "signals"
  | "glossary" | "media" | "topics" | "rankings" | "users" | "imports" | "fact-fields" | "authors" | "audit" | "social" | "verification";

/** Mirrors the approved RLS role matrix. UI convenience only; the database enforces access. */
export const SECTIONS: { key: SectionKey; label: string; roles: Role[]; note: string }[] = [
  { key: "articles", label: "Articles", roles: ["admin", "editor", "author", "reviewer", "translator", "commercial"], note: "Editorial and partner articles, scoped per role by RLS." },
  { key: "companies", label: "Companies", roles: ["admin", "editor", "reviewer", "author", "translator"], note: "Companies, domains and evidenced facts." },
  { key: "markets", label: "Markets", roles: ["admin", "editor", "reviewer", "author", "translator"], note: "Company market presence." },
  { key: "people", label: "People", roles: ["admin", "editor", "reviewer", "author", "translator"], note: "People and company affiliations." },
  { key: "sources", label: "Sources", roles: ["admin", "editor", "reviewer", "author", "translator"], note: "Source registry and verification." },
  { key: "watchlist", label: "Watchlist", roles: ["admin", "editor", "reviewer"], note: "Monitoring registry." },
  { key: "monitoring", label: "Monitoring", roles: ["admin", "editor", "reviewer"], note: "Automated runs, source health and errors." },
  { key: "review", label: "Editorial review", roles: ["admin", "editor", "reviewer"], note: "Side-by-side source and draft review." },
  { key: "signals", label: "Signals", roles: ["admin", "editor", "reviewer", "author"], note: "Monitoring signals and triage (authors see assigned signals)." },
  { key: "glossary", label: "Glossary", roles: ["admin", "editor", "author", "reviewer", "translator"], note: "Glossary terms (read-only for translators)." },
  { key: "media", label: "Media", roles: ["admin", "editor", "author", "commercial"], note: "Media assets." },
  { key: "topics", label: "Topics", roles: ["admin", "editor", "author", "translator", "commercial"], note: "Topic taxonomy." },
  { key: "rankings", label: "Rankings", roles: ["admin", "editor"], note: "Methodologies, editions and entries." },
  { key: "users", label: "Users", roles: ["admin"], note: "Profile activation, roles and desks." },
  { key: "imports", label: "Imports", roles: ["admin", "editor"], note: "CSV imports." },
  { key: "fact-fields", label: "Fact-field settings", roles: ["admin"], note: "Required fact-field rules (admin only)." },
  { key: "authors", label: "Authors", roles: ["admin", "editor"], note: "Bylines used on drafts (managed by editors and admins)." },
  { key: "audit", label: "Audit log", roles: ["admin"], note: "Read-only record of editorial and configuration changes." },
  { key: "social", label: "Social (Instagram)", roles: ["admin"], note: "Instagram packages for published articles: review, approve, post." },
  { key: "verification", label: "Company Verification", roles: ["admin"], note: "Read-only verification queue and history for companies." },
];

export function sectionFor(key: SectionKey) {
  return SECTIONS.find((s) => s.key === key)!;
}

export function canAccess(profile: Profile | null | undefined, key: SectionKey) {
  if (!profile || !profile.active || !profile.role) return false;
  return sectionFor(key).roles.includes(profile.role);
}
