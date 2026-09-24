import { Constants } from "@/integrations/supabase/types";

const EN = Constants.public.Enums;
export type Kind = "companies" | "domains" | "watchlist";
export const ORDER: Kind[] = ["companies", "domains", "watchlist"];
export const HEADERS: Record<Kind, string[]> = {
  companies: ["company_slug", "legal_name", "trade_name", "origin_country_iso", "founded_year", "category", "status", "parent_company_slug", "is_public", "notes"],
  domains: ["company_slug", "normalized_domain", "domain_type", "status", "evidence_url", "notes"],
  watchlist: ["source_key", "label", "kind", "source_type", "url", "query_template", "tier", "company_slug", "country_iso", "source_language", "cadence", "desk", "status", "is_competitor", "requires_subscription", "blocks_automation", "verification_status", "notes"],
};

export type Issue = { column: string; message: string };
export type Action = "create" | "update" | "unchanged" | "rejected";
export type PlanRow = {
  line: number; key: string; action: Action; issues: Issue[]; notes: string[];
  payload?: Record<string, unknown> | undefined; existingId?: string | undefined; parentSlug?: string | null | undefined;
};
export type Plan = { kind: Kind; refused: string | null; rows: PlanRow[] };

type AnyRow = { id: string; slug?: unknown; parent_company_id?: unknown; normalized_domain?: unknown; company_id?: unknown; status?: unknown; verified_by?: unknown; verified_at?: unknown; source_key?: unknown; normalized_url?: unknown; verification_status?: unknown } & { [k: string]: unknown };
type R = {blocks_automation: string; cadence: string; category: string; company_slug: string; country_iso: string; desk: string; domain_type: string; evidence_url: string; founded_year: string; is_competitor: string; is_public: string; kind: string; label: string; legal_name: string; normalized_domain: string; notes: string; origin_country_iso: string; parent_company_slug: string; query_template: string; requires_subscription: string; source_key: string; source_language: string; source_type: string; status: string; tier: string; trade_name: string; url: string; verification_status: string;};
export type Ref = {
  countries: Map<string, string>;             // ISO code -> id
  companies: Map<string, AnyRow>;             // slug -> row
  domains: AnyRow[];
  watch: AnyRow[];
  canVerify: boolean;                          // importer may verify (admin/reviewer)
  userId: string;
  now: string;
  normHost: (v: string) => Promise<string | null>;
  normUrl: (v: string) => Promise<string | null>;
  validHost: (v: string) => Promise<boolean>;
  bcp47: (v: string) => Promise<boolean>;
};

/** Mirror of the watchlist_items tier/source_type check, so the rejection names the row and column. */
const TIER_FOR: Record<string, string[]> = {
  regulator: ["tier_a"], court: ["tier_a"], securities_filing: ["tier_a"], business_registry: ["tier_a"], trademark_registry: ["tier_a"],
  financial_report: ["tier_a", "tier_b"], official_site: ["tier_b"], newsroom: ["tier_b"], company_statement: ["tier_b"],
  association: ["tier_c"], self_regulatory: ["tier_c"], direct_interview: ["tier_c"], media: ["tier_c", "tier_d", "tier_e"],
  press_release_service: ["tier_d"], app_store: ["tier_d"], job_board: ["tier_d"], social_account: ["tier_d", "tier_e"], other: ["tier_d", "tier_e"],
};
const NEEDS_COMPANY = ["company_newsroom", "investor_relations", "securities_filing", "app_store_listing", "job_board", "market_selector_page", "social_account", "compensation_plan_page", "event_calendar"];
const NEEDS_COUNTRY = ["regulator", "court_docket", "business_registry", "trademark_registry"];
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const norm = (v: unknown) => (v === undefined || v === "" ? null : v);
function same(payload: Record<string, unknown>, row: AnyRow) {
  return Object.entries(payload).every(([k, v]) => {
    if (k === "verified_by" || k === "verified_at") return true;
    return JSON.stringify(norm(v)) === JSON.stringify(norm(row[k]));
  });
}
function bool(v: string, col: string, issues: Issue[]) {
  const t = v.trim().toLowerCase();
  if (t === "true") return true;
  if (t === "false") return false;
  issues.push({ column: col, message: `must be true or false, got "${v}"` });
  return false;
}
function enumOf(list: readonly string[], v: string, col: string, issues: Issue[], required = true) {
  const t = v.trim();
  if (!t) { if (required) issues.push({ column: col, message: "is required" }); return null; }
  if (!list.includes(t)) { issues.push({ column: col, message: `invalid value "${t}" (allowed: ${list.join(", ")})` }); return null; }
  return t;
}

export async function planImport(kind: Kind, header: string[], rows: string[][], ref: Ref): Promise<Plan> {
  const want = HEADERS[kind];
  if (header.join(",") !== want.join(","))
    return { kind, refused: `Header does not match the ${kind} format. Expected: ${want.join(",")}`, rows: [] };
  if (kind === "domains" && ref.companies.size === 0) return { kind, refused: "Import companies first: no companies exist yet.", rows: [] };
  if (kind === "watchlist" && (ref.companies.size === 0 || ref.domains.length === 0))
    return { kind, refused: "Import companies and then company domains first.", rows: [] };

  const out: PlanRow[] = [];
  const seen = new Map<string, number>();
  const seenUrl = new Map<string, number>();
  const fileSlugs = new Set(kind === "companies" ? rows.map((r) => (r[0] ?? "").trim()) : []);

  for (let i = 0; i < rows.length; i++) {
    const line = i + 2;
    const cells = rows[i] ?? [];
    const r = Object.fromEntries(want.map((h, j) => [h, (cells[j] ?? "").trim()])) as R;
    const issues: Issue[] = [];
    const notes: string[] = [];
    if (cells.length !== want.length) issues.push({ column: "(row)", message: `has ${cells.length} columns, expected ${want.length}` });
    let key = "";
    let payload: Record<string, unknown> = {};
    let existing: AnyRow | undefined;
    let parentSlug: string | null = null;

    if (kind === "companies") {
      key = r.company_slug;
      if (!SLUG.test(key)) issues.push({ column: "company_slug", message: "must be lowercase letters, digits and hyphens" });
      if (!r.legal_name) issues.push({ column: "legal_name", message: "is required" });
      let country: string | null = null;
      if (r.origin_country_iso) {
        country = ref.countries.get(r.origin_country_iso.toUpperCase()) ?? null;
        if (!country) issues.push({ column: "origin_country_iso", message: `unknown country "${r.origin_country_iso}"` });
      }
      let year: number | null = null;
      if (r.founded_year) {
        year = Number(r.founded_year);
        if (!Number.isInteger(year) || year < 1800 || year > 2100) issues.push({ column: "founded_year", message: "must be an integer between 1800 and 2100, or empty" });
      }
      const status = enumOf(EN.company_status, r.status, "status", issues);
      if (r.parent_company_slug) {
        parentSlug = r.parent_company_slug;
        if (parentSlug === key) issues.push({ column: "parent_company_slug", message: "cannot be the company itself" });
        else if (!ref.companies.has(parentSlug) && !fileSlugs.has(parentSlug)) issues.push({ column: "parent_company_slug", message: `unknown company "${parentSlug}"` });
      }
      if (r.is_public && r.is_public.toLowerCase() !== "false") notes.push("is_public ignored: publication happens only through the database guard.");
      if (r.notes) notes.push("notes are not stored (no notes field on companies).");
      existing = ref.companies.get(key);
      payload = { slug: key, legal_name: r.legal_name, trade_name: r.trade_name || null, origin_country_id: country, founded_year: year, category: r.category || null, status };
      const parentId = parentSlug ? (ref.companies.get(parentSlug)?.id ?? null) : null;
      if (existing && parentSlug && parentId && existing.parent_company_id !== parentId) payload["parent_company_id"] = parentId;
      if (existing && !parentSlug && existing.parent_company_id) payload["parent_company_id"] = null;
    }

    if (kind === "domains") {
      const co = ref.companies.get(r.company_slug);
      if (!co) issues.push({ column: "company_slug", message: `unknown company "${r.company_slug}"` });
      const host = r.normalized_domain ? await ref.normHost(r.normalized_domain) : null;
      if (!host || !(await ref.validHost(host))) issues.push({ column: "normalized_domain", message: `invalid hostname "${r.normalized_domain}"` });
      else if (host !== r.normalized_domain) notes.push(`normalized to ${host}`);
      key = `${r.company_slug}|${host ?? r.normalized_domain}`;
      const type = enumOf(EN.domain_type, r.domain_type, "domain_type", issues);
      let status = enumOf(EN.domain_status, r.status, "status", issues);
      if (r.evidence_url && !(await ref.normUrl(r.evidence_url))) issues.push({ column: "evidence_url", message: "must be an http(s) URL" });
      if (status === "verified" && !(r.evidence_url && ref.canVerify)) {
        status = "unverified";
        notes.push("forced to unverified: a file cannot grant verification without evidence and an authorized verifier.");
      }
      if (r.notes) notes.push("notes are not stored (no notes field on company domains).");
      existing = ref.domains.find((d) => d.normalized_domain === host);
      if (existing && co && existing.company_id !== co.id) issues.push({ column: "normalized_domain", message: `already registered to another company` });
      payload = { company_id: co?.id, normalized_domain: host, domain_type: type, status, evidence_url: r.evidence_url || null };
      if (status === "verified") {
        if (existing?.status === "verified") { payload["verified_by"] = existing.verified_by; payload["verified_at"] = existing.verified_at; }
        else { payload["verified_by"] = ref.userId; payload["verified_at"] = ref.now; }
      } else { payload["verified_by"] = null; payload["verified_at"] = null; }
    }

    if (kind === "watchlist") {
      key = r.source_key;
      if (!/^[a-z0-9][a-z0-9._:-]{1,127}$/.test(key)) issues.push({ column: "source_key", message: "must match ^[a-z0-9][a-z0-9._:-]{1,127}$" });
      if (!r.label) issues.push({ column: "label", message: "is required" });
      const wk = enumOf(EN.watch_kind, r.kind, "kind", issues);
      const st = enumOf(EN.source_type, r.source_type, "source_type", issues);
      const tier = enumOf(EN.source_tier, r.tier, "tier", issues);
      if (st && tier && !TIER_FOR[st]?.includes(tier)) issues.push({ column: "tier", message: `${tier} is not allowed for source_type ${st} (allowed: ${(TIER_FOR[st] ?? []).join(", ")})` });
      const url = r.url ? await ref.normUrl(r.url) : null;
      if (!url) issues.push({ column: "url", message: `invalid URL "${r.url}"` });
      if (r.query_template) {
        const n = r.query_template.split("{query}").length - 1;
        if (n !== 1) issues.push({ column: "query_template", message: "must contain {query} exactly once" });
        else if (!(await ref.normUrl(r.query_template.replace("{query}", "q")))) issues.push({ column: "query_template", message: "must be an http(s) URL template" });
      }
      let company: string | null = null, country: string | null = null;
      if (r.company_slug) { company = (ref.companies.get(r.company_slug)?.id as string) ?? null; if (!company) issues.push({ column: "company_slug", message: `unknown company "${r.company_slug}"` }); }
      if (r.country_iso) { country = ref.countries.get(r.country_iso.toUpperCase()) ?? null; if (!country) issues.push({ column: "country_iso", message: `unknown country "${r.country_iso}"` }); }
      if (wk && NEEDS_COMPANY.includes(wk) && !r.company_slug) issues.push({ column: "company_slug", message: `is required for kind ${wk}` });
      if (wk && NEEDS_COUNTRY.includes(wk) && !r.country_iso) issues.push({ column: "country_iso", message: `is required for kind ${wk}` });
      if (!r.source_language || !(await ref.bcp47(r.source_language))) issues.push({ column: "source_language", message: `invalid BCP 47 code "${r.source_language}"` });
      const cadence = enumOf(EN.watch_cadence, r.cadence, "cadence", issues);
      const desk = enumOf(EN.editorial_desk, r.desk, "desk", issues);
      let status = enumOf(EN.watch_status, r.status, "status", issues);
      const ver = enumOf(EN.source_verification_status, r.verification_status, "verification_status", issues);
      if (ver && ver !== "verified") {
        if (status === "active") issues.push({ column: "status", message: `cannot import a ${ver} item as active` });
        else if (status !== "retired") status = "paused";
      }
      existing = ref.watch.find((w) => w.source_key === key);
      if (url) {
        const clash = ref.watch.find((w) => w.normalized_url === url && w.source_key !== key && w.status !== "retired");
        if (clash) issues.push({ column: "url", message: `normalized URL already used by source_key ${clash.source_key}` });
        if (seenUrl.has(url)) issues.push({ column: "url", message: `duplicate normalized URL (also on line ${seenUrl.get(url)})` });
        else seenUrl.set(url, line);
      }
      payload = {
        source_key: key, label: r.label, kind: wk, source_type_on_conversion: st, url: r.url, normalized_url: url,
        normalized_hostname: url ? await ref.normHost(url) : null, query_template: r.query_template || null, tier,
        company_id: company, country_id: country, source_language: r.source_language, cadence, desk, status,
        is_competitor: bool(r.is_competitor, "is_competitor", issues), requires_subscription: bool(r.requires_subscription, "requires_subscription", issues),
        blocks_automation: bool(r.blocks_automation, "blocks_automation", issues), verification_status: ver, notes: r.notes || null,
      };
      if (ver === "verified") {
        if (existing?.verification_status === "verified" && existing.normalized_url === url) { payload["verified_by"] = existing.verified_by; payload["verified_at"] = existing.verified_at; }
        else { payload["verified_by"] = ref.userId; payload["verified_at"] = ref.now; }
      } else { payload["verified_by"] = null; payload["verified_at"] = null; }
    }

    if (seen.has(key)) issues.push({ column: kind === "watchlist" ? "source_key" : kind === "companies" ? "company_slug" : "normalized_domain", message: `duplicate key (also on line ${seen.get(key)})` });
    else seen.set(key, line);

    const action: Action = issues.length ? "rejected" : !existing ? "create" : same(payload, existing) && (kind !== "companies" || !parentSlug || existing.parent_company_id === ref.companies.get(parentSlug)?.id) ? "unchanged" : "update";
    out.push({ line, key, action, issues, notes, payload, existingId: existing?.id, parentSlug });
  }
  return { kind, refused: null, rows: out };
}
