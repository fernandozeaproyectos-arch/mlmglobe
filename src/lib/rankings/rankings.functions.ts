import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { loadSettings, publicDb } from "@/lib/public/db.server";
import { normalizeCik } from "./sec";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = any;
function must<T>(r: { data: T | null; error: any }): T {
  if (r.error) throw new Error("public query failed");
  return (r.data ?? ([] as unknown)) as T;
}

/* ---------------------------------------------------------------- public */
export const getGlobalRevenue = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ year: z.number().int().min(1950).max(2100).optional(), sec: z.boolean().optional() }).parse(d))
  .handler(async ({ data }) => {
    const db = publicDb();
    const all = must<Row[]>(await db.from("public_global_revenue").select("*").order("fiscal_year", { ascending: false }).order("rank"));
    const years = [...new Set(all.map((r) => r.fiscal_year as number))];
    const year = data.year && years.includes(data.year) ? data.year : years[0] ?? null;
    const rows = all.filter((r) => r.fiscal_year === year).filter((r) => !data.sec || r.details?.sec_filed === true);
    return { years, year, rows, total: all.filter((r) => r.fiscal_year === year).length };
  });

/** Topic → Industry Moves category. Only existing topics are reused. */
export const MOVE_TOPICS: Record<string, string> = {
  expansion: "expansion", "executive-moves": "leadership", "regulation-compliance": "regulatory",
  "products-innovation": "products", technology: "products",
};

export const getIndustryMoves = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ lang: z.enum(["en", "es", "pt"]), category: z.string().max(40).optional() }).parse(d))
  .handler(async ({ data: { lang, category } }) => {
    const db = publicDb();
    const since = new Date(Date.now() - 30 * 86400_000).toISOString();
    const arts = must<Row[]>(await db.from("public_editorial_articles").select("slug,title,dek,published_at").eq("article_language", lang).gte("published_at", since).order("published_at", { ascending: false }).limit(200));
    if (!arts.length) return { items: [] as Row[] };
    const slugs = arts.map((a) => a.slug);
    const [topics, comps, srcs] = await Promise.all([
      db.from("public_article_topics").select("article_slug,slug_en").eq("article_language", lang).in("article_slug", slugs),
      db.from("public_article_companies").select("article_slug,company_slug").eq("article_language", lang).in("article_slug", slugs),
      db.from("public_article_sources").select("*").eq("article_language", lang).in("article_slug", slugs),
    ]);
    const cs = [...new Set(must<Row[]>(comps).map((c) => c.company_slug))];
    const names = cs.length ? must<Row[]>(await db.from("public_companies").select("slug,legal_name,trade_name").in("slug", cs)) : [];
    const seen = new Set<string>(); const perCompany = new Map<string, number>(); const items: Row[] = [];
    for (const a of arts) {
      const cat = must<Row[]>(topics).filter((t) => t.article_slug === a.slug).map((t) => MOVE_TOPICS[t.slug_en]).find(Boolean);
      const company = must<Row[]>(comps).find((c) => c.article_slug === a.slug)?.company_slug;
      const sources = must<Row[]>(srcs).filter((s) => s.article_slug === a.slug);
      if (!cat || !company || !sources.length) continue; // must belong to a company, have a type and a source
      if (category && cat !== category) continue;
      const key = `${company}|${cat}|${a.published_at.slice(0, 10)}`; // same event, several articles → one move
      if (seen.has(key)) { items.find((i) => i.key === key)?.related.push(a.slug); continue; }
      if ((perCompany.get(company) ?? 0) >= 3) continue;
      seen.add(key); perCompany.set(company, (perCompany.get(company) ?? 0) + 1);
      const c = names.find((n) => n.slug === company);
      items.push({ key, category: cat, date: a.published_at, slug: a.slug, title: a.title, dek: a.dek, company_slug: company, company_name: c?.trade_name ?? c?.legal_name ?? company, sources: sources.length, related: [] as string[] });
    }
    return { items };
  });

export const submitCorrection = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({
    companySlug: z.string().regex(/^[a-z0-9-]{1,200}$/).optional().or(z.literal("")),
    field: z.string().trim().min(1).max(200), oldValue: z.string().trim().max(2000).optional(),
    proposedValue: z.string().trim().min(1).max(2000), evidenceUrl: z.string().trim().url().regex(/^https?:\/\//).max(2000).optional().or(z.literal("")),
    name: z.string().trim().min(2).max(200), email: z.string().trim().toLowerCase().email().max(254),
    hp: z.string().max(0), startedAt: z.number().int(), consent: z.literal(true),
  }).safeParse(d))
  .handler(async ({ data: parsed }) => {
    if (!parsed.success) return { ok: false as const };
    const d = parsed.data;
    const settings = await loadSettings(publicDb());
    if (!settings.forms_enabled || !settings.privacy_consent_version) return { ok: false as const, disabled: true };
    if (Date.now() - d.startedAt < 2500) return { ok: true as const };
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const hour = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await db.from("correction_requests").select("id", { count: "exact", head: true }).eq("requester_email", d.email).gte("request_date", hour);
    if ((count ?? 0) >= 3) return { ok: false as const };
    let companyId: string | null = null;
    if (d.companySlug) companyId = (await db.from("companies").select("id").eq("slug", d.companySlug).eq("is_public", true).maybeSingle()).data?.id ?? null;
    const { error } = await db.from("correction_requests").insert({ company_id: companyId, field: d.field, old_value: d.oldValue || null, proposed_value: d.proposedValue, evidence_url: d.evidenceUrl || null, requester_name: d.name, requester_email: d.email });
    return { ok: !error };
  });

/* ---------------------------------------------------------------- admin */
async function editorOnly(ctx: { supabase: any; userId: string }) {
  const { data } = await ctx.supabase.from("profiles").select("role,active").eq("id", ctx.userId).maybeSingle();
  if (!data?.active || !["admin", "editor"].includes(data.role)) throw new Error("Only editors and admins can do this.");
}

export const setCompanyCik = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ companyId: z.string().uuid(), cik: z.string().max(12).nullable() }).parse(d))
  .handler(async ({ data, context }) => {
    await editorOnly(context);
    const cik = data.cik ? normalizeCik(data.cik) : null;
    if (data.cik && !cik) throw new Error("A CIK is up to 10 digits.");
    const { error } = await context.supabase.from("companies").update({ sec_cik: cik }).eq("id", data.companyId);
    if (error) throw new Error(error.message);
    return { ok: true, cik };
  });

export const secSyncNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ companyId: z.string().uuid().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    await editorOnly(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { syncDue } = await import("./sec.server");
    return JSON.parse(JSON.stringify(await syncDue(supabaseAdmin, { force: true, only: data.companyId })));
  });

export const secSuggestCiks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await editorOnly(context);
    const { data: companies } = await context.supabase.from("companies").select("id,legal_name,trade_name");
    const { suggestCiks } = await import("./sec.server");
    return JSON.parse(JSON.stringify(await suggestCiks((companies ?? []).map((c) => ({ ...c, legal_name: c.legal_name ?? "" })))));
  });
