// Server-only verification runner (verify-only; never publishes). Caller passes a service-role client after authorizing.
import { checkOfficialSite, type Resolver } from "./site-check";

type Admin = any;
const RETRY_DAYS: Record<string, number> = { timeout: 7, unreachable_or_tls: 14, access_blocked: 30, dns_failed: 7, dns_no_address: 30 };

/** C sub-reason for a non-active company/master status. */
function statusReason(s: string): string {
  const v = s.toLowerCase();
  if (/acquir|merg/.test(v)) return "C_ACQUIRED_MERGED_REVIEW";
  if (/clos|inactiv|dissolv|liquid/.test(v)) return "C_CLOSED_INACTIVE_REVIEW";
  if (/suspend|watch/.test(v)) return "C_WATCH_SUSPENDED";
  if (/histor/.test(v)) return "C_HISTORICAL_REVIEW";
  return "C_OPERATING_STATUS_REVIEW";
}

/** Editorial flags the automation must never resolve: route straight to C (with a structured sub-reason) without any website visit. */
export function editorialFlag(rec: { publication_eligibility?: string; needs_review?: boolean; raw?: Record<string, unknown> } | null, status: string): string | null {
  if (!rec) return "C_OTHER_REVIEW";
  if (status !== "active") return statusReason(status);
  const cs = String(rec.raw?.["Company Status"] ?? "");
  if (cs && cs !== "ACTIVE") return statusReason(cs);
  const flagged = rec.publication_eligibility === "HOLD_PUBLICATION" || rec.publication_eligibility === "EDITOR_REVIEW_REQUIRED" || !!rec.needs_review;
  if (String(rec.raw?.["Business Model Primary"] ?? "") === "UNRESOLVED") return "C_SALES_MODEL_REVIEW";
  if (!flagged) return null;
  if (!String(rec.raw?.["Legal Name"] ?? "").trim()) return "C_IDENTITY_LEGAL_NAME_REVIEW";
  if (rec.publication_eligibility === "HOLD_PUBLICATION") return "C_HOLD_PUBLICATION";
  return "C_EDITORIAL_REVIEW";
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
    let visited = false;
    if (!blk?.length) payload = { ...base, passed: false, outcome: "A", reason_code: "already_eligible" };
    else {
      // A specific earlier B (technical result) stays authoritative: older generic import flags never convert it to C.
      const flag = last?.outcome === "B" ? null : editorialFlag(rec, c.status);
      if (flag) payload = { ...base, passed: false, outcome: "C", reason_code: flag };
      else if (!url) payload = { ...base, passed: false, outcome: "B", reason_code: "no_official_source_available" };
      else {
        const { data: al } = await admin.from("company_aliases").select("alias_name").eq("company_id", id);
        const names = [c.trade_name, ...(al ?? []).map((a: { alias_name: string }) => a.alias_name)].filter(Boolean) as string[];
        visited = true;
        const r = await checkOfficialSite(url, names, opts.fetchImpl, opts.resolve);
        payload = r.ok
          ? { ...base, passed: true, final_url: r.finalUrl, domain: r.domain, page_title: r.title, matched_signal: r.signal, publication_name: c.trade_name, reason_code: "verified" }
          : { ...base, passed: false, outcome: r.outcome, final_url: r.finalUrl, page_title: r.title ?? null, reason_code: r.code,
              retry_after: RETRY_DAYS[r.code] ? new Date(Date.now() + RETRY_DAYS[r.code]! * 864e5).toISOString() : null };
      }
    }
    const { data, error } = await admin.rpc("record_company_verification", { p: payload });
    out.push({ slug: c.slug, visited, outcome: error ? null : (data as any)?.outcome ?? payload["outcome"], url, final: payload["final_url"] ?? null, code: payload["reason_code"], signal: payload["matched_signal"] ?? null, result: error ? `error: ${error.message}` : data });
  }
  return out;
}

/** One scheduled/manual run: pause check, single-flight lease, ≤25 companies, run record. Never publishes. */
export async function verificationTick(admin: Admin, trigger: "scheduled" | "manual") {
  const { data: s } = await admin.from("company_verification_scheduler").select("paused").eq("id", 1).single();
  if (trigger === "scheduled" && s?.paused !== false) return { skipped: "paused" };
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const { count } = await admin.from("company_verification_runs").select("run_id", { count: "exact", head: true }).like("run_id", `AUTO-VERIFY-${d}-%`);
  const runId = `AUTO-VERIFY-${d}-${String((count ?? 0) + 1).padStart(2, "0")}`;
  const { data: got } = await admin.rpc("verification_acquire_lease", { p_holder: runId, p_seconds: 900 });
  if (!got) return { skipped: "another run in progress" };
  try {
    const { data: auth } = await admin.from("profiles").select("id").eq("role", "admin").eq("active", true).order("created_at").limit(1);
    const authorizedBy = auth?.[0]?.id;
    if (!authorizedBy) return { skipped: "no active admin authorizer" };
    await admin.from("company_verification_runs").insert({ run_id: runId, trigger });
    const { data: cand } = await admin.rpc("verification_candidates", { p_limit: 25 });
    const ids = (cand ?? []).map((r: { company_id: string }) => r.company_id);
    const res = await runCompanyVerification(admin, { runId, authorizedBy, companyIds: ids });
    const by = (o: string) => res.filter((r) => r["outcome"] === o).length;
    const counts = { considered: ids.length, processed: res.filter((r) => !r["skipped"]).length, website_requests: res.filter((r) => r["visited"]).length,
      A: by("A"), B: by("B"), C: by("C"), skipped: res.filter((r) => r["skipped"]).length, errors: res.filter((r) => String(r["result"] ?? "").startsWith("error")).length,
      retry_records: res.filter((r) => r["outcome"] === "B").length, eligible: by("A") };
    await admin.from("company_verification_runs").update({ ended_at: new Date().toISOString(), counts }).eq("run_id", runId);
    return { runId, counts, results: res };
  } catch (e) {
    await admin.from("company_verification_runs").update({ ended_at: new Date().toISOString(), error: String(e) }).eq("run_id", runId);
    throw e;
  } finally {
    await admin.rpc("verification_release_lease", { p_holder: runId });
  }
}
