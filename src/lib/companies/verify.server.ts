// Server-only verification runner (verify-only; never publishes). Caller passes a service-role client after authorizing.
import { checkOfficialSite, type Resolver } from "./site-check";

type Admin = any;
const RETRY_DAYS: Record<string, number> = { timeout: 7, unreachable_or_tls: 14, access_blocked: 30, dns_failed: 7, dns_no_address: 30 };

/** Editorial flags the automation must never resolve: route straight to C without any website visit. */
export function editorialFlag(rec: { publication_eligibility?: string; needs_review?: boolean; raw?: Record<string, unknown> } | null, status: string): string | null {
  if (!rec) return "no_master_record";
  if (status !== "active") return `company_status_${status}`;
  if (rec.publication_eligibility === "HOLD_PUBLICATION") return "hold_publication";
  if (rec.needs_review) return "needs_review";
  const cs = String(rec.raw?.["Company Status"] ?? "");
  if (cs && cs !== "ACTIVE") return `master_status_${cs.toLowerCase()}`;
  if (String(rec.raw?.["Business Model Primary"] ?? "") === "UNRESOLVED") return "sales_model_unresolved";
  return null;
}

export async function runCompanyVerification(admin: Admin, opts: { runId: string; authorizedBy: string; companyIds: string[]; fetchImpl?: typeof fetch; resolve?: Resolver }) {
  const out: Record<string, unknown>[] = [];
  for (const id of opts.companyIds.slice(0, 25)) {
    const { data: c } = await admin.from("companies").select("id,slug,legal_name,trade_name,status,is_public").eq("id", id).single();
    if (!c) continue;
    const { data: prev } = await admin.from("company_verification_attempts").select("outcome,retry_after,run_id").eq("company_id", id).order("checked_at", { ascending: false }).limit(1);
    const last = prev?.[0];
    if (last && (last.outcome === "A" || last.outcome === "C" || (last.retry_after && new Date(last.retry_after) > new Date()))) { out.push({ slug: c.slug, skipped: `previous ${last.outcome} (${last.run_id})` }); continue; }
    const { data: blk } = await admin.rpc("company_publication_blockers", { p_company_id: id });
    const { data: recs } = await admin.from("company_import_records").select("publication_eligibility,needs_review,raw").eq("company_id", id).limit(1);
    const rec = recs?.[0] ?? null;
    const url = String(rec?.raw?.["Official Website"] ?? "").trim();
    const base = { company_id: id, run_id: opts.runId, authorized_by: opts.authorizedBy, requested_url: url || null };
    let payload: Record<string, unknown>;
    if (!blk?.length) payload = { ...base, passed: false, outcome: "A", reason_code: "already_eligible" };
    else {
      const flag = editorialFlag(rec, c.status);
      if (flag) payload = { ...base, passed: false, outcome: "C", reason_code: flag };
      else if (!url) payload = { ...base, passed: false, outcome: "B", reason_code: "no_master_website" };
      else {
        const { data: al } = await admin.from("company_aliases").select("alias").eq("company_id", id);
        const names = [c.trade_name, ...(al ?? []).map((a: { alias: string }) => a.alias)].filter(Boolean) as string[];
        const r = await checkOfficialSite(url, names, opts.fetchImpl, opts.resolve);
        payload = r.ok
          ? { ...base, passed: true, final_url: r.finalUrl, domain: r.domain, page_title: r.title, matched_signal: r.signal, publication_name: c.trade_name, reason_code: "verified" }
          : { ...base, passed: false, outcome: r.outcome, final_url: r.finalUrl, page_title: r.title ?? null, reason_code: r.code,
              retry_after: RETRY_DAYS[r.code] ? new Date(Date.now() + RETRY_DAYS[r.code]! * 864e5).toISOString() : null };
      }
    }
    // A blocker-free company with no new proof stays recorded as already eligible.
    if (payload["outcome"] === "A" && !payload["passed"]) payload = { ...payload, outcome: "B" };
    const { data, error } = await admin.rpc("record_company_verification", { p: payload });
    out.push({ slug: c.slug, url, final: payload["final_url"] ?? null, code: payload["reason_code"], signal: payload["matched_signal"] ?? null, result: error ? `error: ${error.message}` : data });
  }
  return out;
}
