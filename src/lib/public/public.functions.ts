import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { publicDb, loadSettings, siteOrigin, cleanQuery } from "./db.server";

/* eslint-disable @typescript-eslint/no-explicit-any */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
const LangZ = z.enum(["en", "es", "pt"]);
const SlugZ = z.string().min(1).max(200).regex(/^[a-z0-9-]+$/);
const PAGE_SIZE = 20;
/** The two existing guides shown as Resources (existing published stories only). */
const RESOURCE_SLUGS: Record<"en" | "es" | "pt", string[]> = {
  en: ["how-to-read-direct-selling-earnings-rankings", "income-claims-checklist-network-marketers"],
  es: ["como-leer-resultados-venta-directa-rankings-ingresos", "verificaciones-afirmaciones-ingresos-network-marketing"],
  pt: ["como-ler-resultados-venda-direta-rankings-receita", "verificacoes-alegacoes-renda-network-marketing"],
};

function must<T>(r: { data: T | null; error: any }): T {
  if (r.error) throw new Error("public query failed");
  return (r.data ?? ([] as unknown)) as T;
}
function one(r: { data: any; error: any }): Row | null {
  if (r.error) throw new Error("public query failed");
  return r.data ?? null;
}
const uniq = <T,>(a: T[]) => [...new Set(a)];
/** Public company names via the capped lookup (24 slugs per call). */
export async function companyNames(db: any, slugs: string[]): Promise<Row[]> {
  const all = uniq(slugs.filter(Boolean)); const out: Row[] = [];
  for (let i = 0; i < all.length; i += 24) out.push(...must<Row[]>(await db.rpc("company_names", { p_slugs: all.slice(i, i + 24) })));
  return out;
}

/* ------------------------------------------------------------ shell */
export const getShell = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ lang: LangZ }).parse(d))
  .handler(async ({ data }) => {
    const db = publicDb();
    const settings = await loadSettings(db);
    const origin = await siteOrigin(settings);
    const inst = must<Row[]>(await db.from("public_institutional_pages").select("page_key").eq("page_language", data.lang));
    const authors = must<Row[]>(await db.from("public_authors").select("slug").limit(1));
    return { settings, origin, publishedPages: inst.map((r) => r.page_key as string), hasAuthors: authors.length > 0 };
  });

/* ------------------------------------------------------------ home */
export const getHome = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ lang: LangZ }).parse(d))
  .handler(async ({ data: { lang } }) => {
    const db = publicDb();
    const articles = must<Row[]>(await db.from("public_editorial_articles")
      .select("slug,title,dek,format,author_name,author_slug,published_at,image_alt,image_path,image_width,image_height,primary_source_publication")
      .eq("article_language", lang).order("published_at", { ascending: false }).limit(13));
    // Home editorial blocks: reuse existing topics/formats only.
    const sel = "slug,title,dek,format,author_name,published_at,image_alt,image_path,image_width,image_height";
    const RES = RESOURCE_SLUGS;
    const mv = must<Row[]>(await db.from("public_article_topics").select("article_slug").eq("article_language", lang).eq(lang !== "es" ? "slug_en" : "slug_es", lang !== "es" ? "executive-moves" : "movimientos-ejecutivos"));
    const moves = mv.length ? must<Row[]>(await db.from("public_editorial_articles").select(sel).eq("article_language", lang).in("slug", mv.map((m) => m.article_slug)).order("published_at", { ascending: false }).limit(3)) : [];
    const resources = must<Row[]>(await db.from("public_editorial_articles").select(sel).eq("article_language", lang).in("slug", RES[lang]).order("published_at", { ascending: false }).limit(3));
    const analysis = must<Row[]>(await db.from("public_editorial_articles").select(sel).eq("article_language", lang).eq("format", "analysis").not("slug", "in", `(${RES[lang].join(",")})`).order("published_at", { ascending: false }).limit(3));
    const rev = must<Row[]>(await (db as any).rpc("public_revenue_ranking", {}));
    const fy = rev.length ? Math.max(...rev.map((r) => r.fiscal_year as number)) : null;
    const revenueTop = rev.filter((r) => r.fiscal_year === fy).sort((a, b) => a.rank - b.rank).slice(0, 3)
      .map((r) => ({ rank: r.rank, name: r.trade_name ?? r.legal_name, company_slug: r.company_slug ?? null, revenue_usd: r.revenue_usd }));

    const recentSlugs = articles.map((a) => a.slug);
    let companies: Row[] = [];
    if (recentSlugs.length) {
      const links = must<Row[]>(await db.from("public_article_companies").select("company_slug").eq("article_language", lang).in("article_slug", recentSlugs));
      const cs = uniq(links.map((l) => l.company_slug)).slice(0, 6);
      if (cs.length) companies = await companyNames(db, cs);
    }
    const people = must<Row[]>(await db.from("public_people").select("slug,full_name,person_type,country_iso").limit(6));
    const mk = must<Row[]>(await db.rpc("market_countries"));
    const ac = must<Row[]>(await db.from("public_article_countries").select("iso_code,name_en,name_es,slug_en,slug_es").eq("article_language", lang).limit(500));
    const countries = must<Row[]>(await db.from("public_countries").select("iso_code,name_en,name_es,slug_en,slug_es")
      .in("iso_code", uniq([...mk, ...ac].map((m) => m.iso_code)).slice(0, 200)));
    const rankings = must<Row[]>(await db.from("public_rankings").select("slug,title_en,title_es,cutoff_date,published_at").order("published_at", { ascending: false }).limit(3));
    const partner = must<Row[]>(await db.from("public_partner_articles").select("slug,title,dek,partner_type,published_at").eq("article_language", lang).order("published_at", { ascending: false }).limit(3));
    const placements = must<Row[]>(await db.from("public_sponsorship_placements").select("*").eq("placement", "home_partner").eq("article_language", lang).limit(3));
    return { articles, companies, people, markets: countries.slice(0, 12), rankings, partner, placements, moves, analysis, resources, revenueFy: fy, revenueTop };
  });

/* ------------------------------------------------------------ news */
export const listNews = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({
    lang: LangZ, page: z.number().int().min(1).max(500).default(1),
    topic: SlugZ.optional(), format: z.enum(["brief", "news", "analysis", "interview", "profile", "release"]).optional(),
    country: SlugZ.optional(),
  }).parse(d))
  .handler(async ({ data: { lang, page, topic, format, country } }) => {
    const db = publicDb();
    let slugFilter: string[] | null = null;
    if (topic) {
      const r = must<Row[]>(await db.from("public_article_topics").select("article_slug").eq("article_language", lang).eq(lang !== "es" ? "slug_en" : "slug_es", topic));
      slugFilter = r.map((x) => x.article_slug);
    }
    if (country) {
      const r = must<Row[]>(await db.from("public_article_countries").select("article_slug").eq("article_language", lang).eq(lang !== "es" ? "slug_en" : "slug_es", country));
      const s = r.map((x) => x.article_slug);
      slugFilter = slugFilter ? slugFilter.filter((x) => s.includes(x)) : s;
    }
    let q = db.from("public_editorial_articles").select("slug,title,dek,format,author_name,author_slug,published_at,image_alt,image_path,image_width,image_height", { count: "exact" })
      .eq("article_language", lang).order("published_at", { ascending: false }).order("slug").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    if (format) q = q.eq("format", format);
    if (slugFilter) q = q.in("slug", slugFilter.length ? slugFilter.slice(0, 500) : ["__none__"]);
    const r = await q;
    const items = must<Row[]>(r);
    // Filter options offered only when they have results.
    const topicRows = must<Row[]>(await db.from("public_article_topics").select("slug_en,slug_es,name_en,name_es").eq("article_language", lang).limit(1000));
    const topics = uniq(topicRows.map((x) => JSON.stringify({ slug: lang !== "es" ? x.slug_en : x.slug_es, name: lang !== "es" ? x.name_en : x.name_es }))).map((s) => JSON.parse(s));
    const fmts = uniq(must<Row[]>(await db.from("public_editorial_articles").select("format").eq("article_language", lang).limit(1000)).map((x) => x.format as string));
    const cRows = must<Row[]>(await db.from("public_article_countries").select("slug_en,slug_es,name_en,name_es").eq("article_language", lang).limit(1000));
    const countries = uniq(cRows.map((x) => JSON.stringify({ slug: lang !== "es" ? x.slug_en : x.slug_es, name: lang !== "es" ? x.name_en : x.name_es }))).map((s) => JSON.parse(s));
    return { items, total: r.count ?? 0, page, pageSize: PAGE_SIZE, topics, formats: fmts, countries };
  });

/* ------------------------------------------------------------ analysis / resources lists */
export const listEditorialSection = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ lang: LangZ, kind: z.enum(["analysis", "resources"]), page: z.number().int().min(1).max(500).default(1) }).parse(d))
  .handler(async ({ data: { lang, kind, page } }) => {
    const db = publicDb();
    const res = RESOURCE_SLUGS[lang];
    let q = db.from("public_editorial_articles").select("slug,title,dek,format,author_name,author_slug,published_at,image_alt,image_path,image_width,image_height", { count: "exact" })
      .eq("article_language", lang).order("published_at", { ascending: false }).order("slug").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    q = kind === "resources" ? q.in("slug", res) : q.eq("format", "analysis").not("slug", "in", `(${res.join(",")})`);
    const r = await q;
    return { items: must<Row[]>(r), total: r.count ?? 0, page, pageSize: PAGE_SIZE };
  });

async function articleExtras(db: ReturnType<typeof publicDb>, lang: "en" | "es" | "pt", slug: string) {
  const [sources, topics, comps, people, countries, corrections, trans] = await Promise.all([
    db.from("public_article_sources").select("role,is_primary,publication_name,source_title,url,published_date,archive_url").eq("article_language", lang).eq("article_slug", slug),
    db.from("public_article_topics").select("slug_en,slug_es,name_en,name_es").eq("article_language", lang).eq("article_slug", slug),
    db.from("public_article_companies").select("company_slug").eq("article_language", lang).eq("article_slug", slug),
    db.from("public_article_people").select("person_slug,full_name").eq("article_language", lang).eq("article_slug", slug),
    db.from("public_article_countries").select("iso_code,name_en,name_es,slug_en,slug_es").eq("article_language", lang).eq("article_slug", slug),
    db.from("public_article_corrections").select("corrected_at,correction_text").eq("article_language", lang).eq("article_slug", slug).order("corrected_at"),
    db.from("public_article_translations").select("*").or(`and(source_language.eq.${lang},source_slug.eq.${slug}),and(target_language.eq.${lang},target_slug.eq.${slug})`),
  ]);
  const cSlugs = must<Row[]>(comps).map((c) => c.company_slug);
  const companies = cSlugs.length ? await companyNames(db, cSlugs) : [];
  // Whole translation group: find the source (original) article, then every published translation of it.
  const direct = must<Row[]>(trans);
  const asTarget = direct.find((t) => t.target_language === lang && t.target_slug === slug);
  const root = asTarget ? { lang: asTarget.source_language, slug: asTarget.source_slug } : { lang, slug };
  const group = asTarget
    ? must<Row[]>(await db.from("public_article_translations").select("*").eq("source_language", root.lang).eq("source_slug", root.slug))
    : direct.filter((t) => t.source_language === lang && t.source_slug === slug);
  const counterparts: { lang: string; slug: string }[] = [];
  if (asTarget) counterparts.push(root);
  for (const t of group) if (!(t.target_language === lang && t.target_slug === slug)) counterparts.push({ lang: t.target_language, slug: t.target_slug });
  return {
    sources: must<Row[]>(sources), topics: must<Row[]>(topics), companies, people: must<Row[]>(people),
    countries: must<Row[]>(countries), corrections: must<Row[]>(corrections), counterparts,
  };
}

export const getArticle = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ lang: LangZ, slug: SlugZ, partner: z.boolean().default(false) }).parse(d))
  .handler(async ({ data: { lang, slug, partner } }) => {
    const db = publicDb();
    const view = partner ? "public_partner_articles" : "public_editorial_articles";
    const a = one(await db.from(view).select("*").eq("article_language", lang).eq("slug", slug).maybeSingle());
    if (!a) {
      // Previous address of a published article: permanent redirect to the current canonical slug.
      const r = one(await db.from("public_article_redirects" as never).select("current_slug,nature").eq("article_language", lang).eq("old_slug", slug).maybeSingle()) as { current_slug: string; nature: string } | null;
      if (r && r.current_slug !== slug && (r.nature === "partner") === partner) return { redirectTo: r.current_slug } as const;
      return null;
    }
    const extras = await articleExtras(db, lang, slug);
    let related: Row[] = [];
    if (!partner) {
      // Explicit relationships first (shared companies, then topics), then recency within the language.
      const byCompany = extras.companies.length ? must<Row[]>(await db.from("public_article_companies").select("article_slug").eq("article_language", lang).in("company_slug", extras.companies.map((c) => c.slug)).neq("article_slug", slug).limit(20)) : [];
      const tKey = lang !== "es" ? "slug_en" : "slug_es";
      const byTopic = extras.topics.length ? must<Row[]>(await db.from("public_article_topics").select("article_slug").eq("article_language", lang).in(tKey, extras.topics.map((t) => t[tKey])).neq("article_slug", slug).limit(20)) : [];
      const ordered = uniq([...byCompany, ...byTopic].map((r) => r.article_slug)).slice(0, 4);
      if (ordered.length) {
        const rows = must<Row[]>(await db.from("public_editorial_articles").select("slug,title,format,published_at").eq("article_language", lang).in("slug", ordered));
        related = ordered.map((s) => rows.find((r) => r.slug === s)).filter(Boolean) as Row[];
      }
      if (related.length < 4) {
        const recent = must<Row[]>(await db.from("public_editorial_articles").select("slug,title,format,published_at").eq("article_language", lang).neq("slug", slug).order("published_at", { ascending: false }).limit(8));
        for (const r of recent) if (related.length < 4 && !related.some((x) => x.slug === r.slug)) related.push(r);
      }
    }
    // Counterparts only when the translated article is itself public in the same view.
    let counterparts = extras.counterparts;
    if (counterparts.length) {
      const ok = must<Row[]>(await db.from(view).select("article_language,slug").in("slug", counterparts.map((c) => c.slug)));
      counterparts = counterparts.filter((c) => ok.some((o) => o.article_language === c.lang && o.slug === c.slug));
    }
    return { article: a, ...extras, counterparts, related };
  });

/* ------------------------------------------------------------ companies */
export const listCompanies = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ page: z.number().int().min(1).max(500).default(1), letter: z.string().regex(/^[a-z#]$/).optional(), q: z.string().max(100).optional() }).parse(d))
  .handler(async ({ data: { page, letter, q } }) => {
    const db = publicDb();
    const items = must<Row[]>(await db.rpc("company_directory", { p_page: page, p_letter: letter ?? null, p_q: q?.trim() || null } as any));
    return { items, total: Number(items[0]?.total ?? 0), page, pageSize: 24 };
  });

export const getCompany = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ lang: LangZ, slug: SlugZ }).parse(d))
  .handler(async ({ data: { lang, slug } }) => {
    const db = publicDb();
    const c = (must<Row[]>(await db.rpc("company_profile", { p_slug: slug }))[0] ?? null);
    if (!c) return null;
    const rel = one(await db.rpc("company_related", { p_slug: slug })) ?? {};
    const wrap = (v: any) => ({ data: Array.isArray(v) ? v : [], error: null });
    const [facts, evidence, domains, markets, people] = [wrap(rel.facts), wrap(rel.evidence), wrap(rel.domains), wrap(rel.markets), wrap(rel.people)];
    const [links, entries] = await Promise.all([
      db.from("public_article_companies").select("article_slug").eq("article_language", lang).eq("company_slug", slug).limit(50),
      db.from("public_ranking_entries").select("edition_slug,position,score").eq("company_slug", slug),
    ]);
    const fin = must<Row[]>(await (db as any).rpc("public_revenue_ranking", { p_slug: slug }))[0] ?? null;
    const aSlugs = must<Row[]>(links).map((l) => l.article_slug);
    const articles = aSlugs.length ? must<Row[]>(await db.from("public_editorial_articles").select("slug,title,format,published_at").eq("article_language", lang).in("slug", aSlugs).order("published_at", { ascending: false }).limit(10)) : [];
    const en = must<Row[]>(entries);
    const eds = en.length ? must<Row[]>(await db.from("public_rankings").select("slug,title_en,title_es").in("slug", en.map((e) => e.edition_slug))) : [];
    const origin = c.origin_country_iso ? one(await db.from("public_countries").select("*").eq("iso_code", c.origin_country_iso).maybeSingle()) : null;
    const parent = c.parent_company_slug ? ((await companyNames(db, [c.parent_company_slug]))[0] ?? null) : null;
    return {
      company: c, facts: must<Row[]>(facts), evidence: must<Row[]>(evidence), domains: must<Row[]>(domains), markets: must<Row[]>(markets),
      people: must<Row[]>(people), articles, rankings: en.map((e) => ({ ...e, edition: eds.find((x) => x.slug === e.edition_slug) })).filter((e) => e.edition),
      origin, parent, financial: fin,
    };
  });

/* ------------------------------------------------------------ people */
export const listPeople = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ page: z.number().int().min(1).max(500).default(1), type: z.enum(["executive", "founder", "field_leader", "distributor", "specialist", "other"]).optional() }).parse(d))
  .handler(async ({ data: { page, type } }) => {
    const db = publicDb();
    let q = db.from("public_people").select("slug,full_name,person_type,country_iso", { count: "exact" }).order("full_name").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    if (type) q = q.eq("person_type", type);
    const r = await q;
    return { items: must<Row[]>(r), total: r.count ?? 0, page, pageSize: PAGE_SIZE };
  });

export const getPerson = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ lang: LangZ, slug: SlugZ }).parse(d))
  .handler(async ({ data: { lang, slug } }) => {
    const db = publicDb();
    const p = one(await db.from("public_people").select("*").eq("slug", slug).maybeSingle());
    if (!p) return null;
    const [roles, links, entries] = await Promise.all([
      db.rpc("person_companies", { p_person_slug: slug }),
      db.from("public_article_people").select("article_slug").eq("article_language", lang).eq("person_slug", slug).limit(50),
      db.from("public_ranking_entries").select("edition_slug,position,score").eq("person_slug", slug),
    ]);
    const aSlugs = must<Row[]>(links).map((l) => l.article_slug);
    const articles = aSlugs.length ? must<Row[]>(await db.from("public_editorial_articles").select("slug,title,format,published_at").eq("article_language", lang).in("slug", aSlugs).order("published_at", { ascending: false }).limit(10)) : [];
    const rs = must<Row[]>(roles);
    const comps = await companyNames(db, rs.map((r: Row) => r.company_slug));
    const en = must<Row[]>(entries);
    const eds = en.length ? must<Row[]>(await db.from("public_rankings").select("slug,title_en,title_es").in("slug", en.map((e) => e.edition_slug))) : [];
    const country = p.country_iso ? one(await db.from("public_countries").select("*").eq("iso_code", p.country_iso).maybeSingle()) : null;
    return {
      person: p, roles: rs.map((r) => ({ ...r, company: comps.find((c) => c.slug === r.company_slug) ?? null })), articles, country,
      rankings: en.map((e) => ({ ...e, edition: eds.find((x) => x.slug === e.edition_slug) })).filter((e) => e.edition),
    };
  });

/* ------------------------------------------------------------ markets */
async function activeCountries(db: ReturnType<typeof publicDb>, lang: "en" | "es" | "pt") {
  const mk = must<Row[]>(await db.rpc("market_countries"));
  const ac = must<Row[]>(await db.from("public_article_countries").select("iso_code").eq("article_language", lang).limit(2000));
  const isos = uniq([...mk, ...ac].map((r) => r.iso_code));
  if (!isos.length) return [];
  return must<Row[]>(await db.from("public_countries").select("*").in("iso_code", isos).order(lang !== "es" ? "name_en" : "name_es"));
}

export const listMarkets = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ lang: LangZ }).parse(d))
  .handler(async ({ data: { lang } }) => ({ items: await activeCountries(publicDb(), lang) }));

export const getMarket = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ lang: LangZ, slug: SlugZ }).parse(d))
  .handler(async ({ data: { lang, slug } }) => {
    const db = publicDb();
    const c = one(await db.from("public_countries").select("*").eq(lang !== "es" ? "slug_en" : "slug_es", slug).maybeSingle());
    if (!c) return null;
    const ops = must<Row[]>(await db.rpc("market_companies", { p_iso: c.iso_code }));
    const links = must<Row[]>(await db.from("public_article_countries").select("article_slug").eq("article_language", lang).eq("iso_code", c.iso_code).limit(50));
    if (!ops.length && !links.length) return null; // no eligible public activity: not a public market page
    const comps = await companyNames(db, ops.map((o: Row) => o.company_slug));
    const articles = links.length ? must<Row[]>(await db.from("public_editorial_articles").select("slug,title,format,published_at").eq("article_language", lang).in("slug", links.map((l) => l.article_slug)).order("published_at", { ascending: false }).limit(10)) : [];
    const people = must<Row[]>(await db.from("public_people").select("slug,full_name,person_type").eq("country_iso", c.iso_code).limit(12));
    return { country: c, operations: ops.map((o) => ({ ...o, company: comps.find((x) => x.slug === o.company_slug) ?? null })), articles, people };
  });

/* ------------------------------------------------------------ rankings */
export const listRankings = createServerFn({ method: "GET" }).handler(async () => {
  const db = publicDb();
  return { items: must<Row[]>(await db.from("public_rankings").select("*").order("published_at", { ascending: false })) };
});

export const getEdition = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ slug: SlugZ }).parse(d))
  .handler(async ({ data: { slug } }) => {
    const db = publicDb();
    const e = one(await db.from("public_rankings").select("*").eq("slug", slug).maybeSingle());
    if (!e) return null;
    const [entries, metrics, corrections] = await Promise.all([
      db.from("public_ranking_entries").select("*").eq("edition_slug", slug).order("position"),
      db.from("public_ranking_entry_metrics").select("*").eq("edition_slug", slug).order("position"),
      db.from("public_ranking_corrections").select("*").eq("edition_slug", slug).order("created_at"),
    ]);
    const en = must<Row[]>(entries);
    const cs = en.filter((x) => x.company_slug).map((x) => x.company_slug);
    const ps = en.filter((x) => x.person_slug).map((x) => x.person_slug);
    const is = en.filter((x) => x.country_iso).map((x) => x.country_iso);
    const [comps, people, countries] = await Promise.all([
      companyNames(db, cs).then((data) => ({ data, error: null })),
      ps.length ? db.from("public_people").select("slug,full_name").in("slug", ps) : Promise.resolve({ data: [], error: null }),
      is.length ? db.from("public_countries").select("*").in("iso_code", is) : Promise.resolve({ data: [], error: null }),
    ]);
    return { edition: e, entries: en, metrics: must<Row[]>(metrics), corrections: must<Row[]>(corrections), companies: must<Row[]>(comps as any), people: must<Row[]>(people as any), countries: must<Row[]>(countries as any) };
  });

/* ------------------------------------------------------------ partner, authors */
export const listPartner = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ lang: LangZ }).parse(d))
  .handler(async ({ data: { lang } }) => {
    const db = publicDb();
    const items = must<Row[]>(await db.from("public_partner_articles").select("slug,title,dek,partner_type,published_at").eq("article_language", lang).order("published_at", { ascending: false }).limit(50));
    const placements = must<Row[]>(await db.from("public_sponsorship_placements").select("*").eq("placement", "partner_index").eq("article_language", lang));
    const countries = must<Row[]>(await db.from("public_countries").select("iso_code,name_en,name_es").order(lang !== "es" ? "name_en" : "name_es"));
    return { items, placements, countries };
  });

export const listAuthors = createServerFn({ method: "GET" }).handler(async () => ({
  items: must<Row[]>(await publicDb().from("public_authors").select("slug,display_name,credentials").order("display_name")),
}));

export const getAuthor = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ lang: LangZ, slug: SlugZ }).parse(d))
  .handler(async ({ data: { lang, slug } }) => {
    const db = publicDb();
    const a = one(await db.from("public_authors").select("*").eq("slug", slug).maybeSingle());
    if (!a) return null;
    const articles = must<Row[]>(await db.from("public_editorial_articles").select("slug,title,format,published_at").eq("article_language", lang).eq("author_slug", slug).order("published_at", { ascending: false }).limit(20));
    return { author: a, articles };
  });

/* ------------------------------------------------------------ institutional */
export const getInstitutional = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ lang: LangZ, key: z.enum(["about", "editorial_policy", "sources_verification", "corrections_policy", "partner_policy", "contact", "privacy", "terms"]) }).parse(d))
  .handler(async ({ data: { lang, key } }) => {
    const db = publicDb();
    const page = one(await db.from("public_institutional_pages").select("*").eq("page_language", lang).eq("page_key", key).maybeSingle());
    const others = must<Row[]>(await db.from("public_institutional_pages").select("page_language").neq("page_language", lang).eq("page_key", key));
    return { page, counterpartPublished: others.length > 0, publishedLangs: others.map((o) => o.page_language as string) };
  });

/* ------------------------------------------------------------ search */
export const searchSite = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ lang: LangZ, q: z.string().max(200), type: z.enum(["all", "article", "company", "person", "market"]).default("all") }).parse(d))
  .handler(async ({ data: { lang, q, type } }) => {
    const term = cleanQuery(q);
    if (term.length < 2) return { term, groups: null };
    const db = publicDb();
    const like = `%${term}%`;
    const want = (t: string) => type === "all" || type === t;
    const LIMIT = 10;
    const [arts, comps, ppl, mkts] = await Promise.all([
      want("article") ? db.from("public_editorial_articles").select("slug,title,published_at").eq("article_language", lang).or(`title.ilike.${like},dek.ilike.${like}`).order("published_at", { ascending: false }).limit(LIMIT) : null,
      want("company") ? db.rpc("company_search", { p_q: term }) : null,
      want("person") ? db.from("public_people").select("slug,full_name,person_type").ilike("full_name", like).limit(LIMIT) : null,
      want("market") ? activeCountries(db, lang).then((cs) => cs.filter((c) => (lang !== "es" ? c.name_en : c.name_es).toLowerCase().includes(term.toLowerCase())).slice(0, LIMIT)) : null,
    ]);
    return {
      term,
      groups: {
        article: arts ? must<Row[]>(arts as any) : [], company: comps ? must<Row[]>(comps as any) : [],
        person: ppl ? must<Row[]>(ppl as any) : [], market: (mkts as Row[] | null) ?? [],
      },
    };
  });
