import { createFileRoute, getRouteApi, notFound } from "@tanstack/react-router";
import { z } from "zod";
import {
  getInstitutional, listAuthors, listEditorialSection, listCompanies, listMarkets, listNews, listPartner, listPeople, listRankings, searchSite,
} from "@/lib/public/public.functions";
import { othersFor, PAGE_KEY, path, SEGMENTS, t, type Lang, type Section } from "@/lib/public/i18n";
import { breadcrumb, seo } from "@/lib/public/seo";
import { ArticleItem, Empty, EmptyState, Initials, PageHeader, Pager, PartnerLabel } from "@/components/site/Parts";
import { InquiryForm, NewsletterForm } from "@/components/site/Forms";
import { ErrorBody, NotFoundBody } from "@/components/site/NotFound";
import { RankingsHub } from "@/components/site/Rankings";

/* eslint-disable @typescript-eslint/no-explicit-any */
const parent = getRouteApi("/$lang");
const Search = z.object({
  page: z.coerce.number().int().min(1).max(500).optional().catch(undefined),
  topic: z.string().regex(/^[a-z0-9-]{1,80}$/).optional().catch(undefined),
  format: z.enum(["brief", "news", "analysis", "interview", "profile", "release"]).optional().catch(undefined),
  country: z.string().regex(/^[a-z0-9-]{1,80}$/).optional().catch(undefined),
  letter: z.string().regex(/^[a-z#]$/).optional().catch(undefined),
  type: z.enum(["all", "article", "company", "person", "market", "executive", "founder", "field_leader", "distributor", "specialist", "other"]).optional().catch(undefined),
  q: z.string().max(200).optional().catch(undefined),
});

type Loaded = { section: Section; origin: string; alternate: Partial<Record<Lang, string>> | null; data: any; noindex: boolean; filtered: boolean };

export const Route = createFileRoute("/$lang/$section/")({
  validateSearch: Search,
  loaderDeps: ({ search }) => search,
  loader: async ({ params, context, deps, parentMatchPromise }): Promise<Loaded> => {
    const lang = params.lang as Lang;
    const section = (context as { section: Section }).section;
    const origin = ((await parentMatchPromise) as any)?.loaderData?.origin ?? "";
    const page = deps.page ?? 1;
    const filtered = !!(deps.topic || deps.format || deps.country || deps.letter || (section === "companies" && deps.q) || (deps.type && deps.type !== "all") || page > 1);
    const alt = othersFor(lang, (l) => path(l, section));
    switch (section) {
      case "news": return { section, origin, alternate: alt, filtered, noindex: filtered, data: await listNews({ data: { lang, page, topic: deps.topic, format: deps.format, country: deps.country } }) };
      case "companies": return { section, origin, alternate: alt, filtered, noindex: filtered, data: await listCompanies({ data: { page, letter: deps.letter, q: deps.q?.slice(0, 100) } }) };
      case "people": {
        const type = deps.type && !["all", "article", "company", "person", "market"].includes(deps.type) ? (deps.type as any) : undefined;
        return { section, origin, alternate: alt, filtered, noindex: filtered, data: await listPeople({ data: { page, type } }) };
      }
      case "markets": return { section, origin, alternate: alt, filtered: false, noindex: false, data: await listMarkets({ data: { lang } }) };
      case "rankings": {
        const r = await listRankings();
        return { section, origin, alternate: alt, filtered: false, noindex: r.items.length === 0, data: r };
      }
      case "partner": return { section, origin, alternate: alt, filtered: false, noindex: false, data: await listPartner({ data: { lang } }) };
      case "search": {
        const type = (["all", "article", "company", "person", "market"].includes(deps.type ?? "") ? deps.type : "all") as any;
        return { section, origin, alternate: null, filtered: true, noindex: true, data: { ...(await searchSite({ data: { lang, q: deps.q ?? "", type } })), type } };
      }
      case "authors": {
        const r = await listAuthors();
        if (!r.items.length) throw notFound();
        return { section, origin, alternate: alt, filtered: false, noindex: false, data: r };
      }
      case "newsletter": return { section, origin, alternate: alt, filtered: false, noindex: false, data: null };
      case "analysis":
      case "resources": {
        const r = await listEditorialSection({ data: { lang, kind: section, page } });
        if (!r.items.length) throw notFound();
        return { section, origin, alternate: alt, filtered: page > 1, noindex: page > 1, data: r };
      }
      case "data": throw notFound();
      default: {
        const key = PAGE_KEY[section] as any;
        const r = await getInstitutional({ data: { lang, key } });
        const published = !!r.page || section === "about";
        const pubAlt = section === "about" ? alt : r.page ? Object.fromEntries(Object.entries(alt).filter(([l]) => (r.publishedLangs ?? []).includes(l))) : {};
        return { section, origin, alternate: Object.keys(pubAlt).length ? pubAlt : null, filtered: false, noindex: !published, data: r };
      }
    }
  },
  head: ({ loaderData, params, matches }) => {
    if (!loaderData) return { meta: [{ title: "MLM Globe" }, { name: "robots", content: "noindex" }] };
    const origin = loaderData.origin; void matches;
    const lang = params.lang as Lang;
    const L = t(lang);
    const s = loaderData.section;
    const inst = s !== "news" && loaderData.data?.page?.title;
    const title = `${inst || (s === "rankings" && loaderData.noindex ? `${L.rankings} — ${L.coming_soon}` : L[s])} | MLM Globe`;
    const description = descFor(lang, s, loaderData);
    const self = path(lang, s);
    return seo({
      origin, lang, title, description, path: self, noindex: loaderData.noindex,
      alternates: loaderData.alternate,
      jsonLd: loaderData.noindex ? [] : [breadcrumb(origin, [{ name: L.home, path: `/${lang}` }, { name: L[s], path: self }])],
    });
  },
  component: SectionIndex,
  notFoundComponent: NotFoundBody,
  errorComponent: ErrorBody,
});

function descFor(lang: Lang, s: Section, d: Loaded) {
  const en = lang === "en";
  const m: Partial<Record<Section, string>> = {
    news: en ? "Latest verified direct selling and network marketing news from the MLM Globe English edition." : "Últimas noticias verificadas de venta directa y marketing multinivel de la edición en español de MLM Globe.",
    companies: en ? "Evidence-backed profiles of direct selling companies: origin, status, official websites, markets and coverage." : "Perfiles de compañías de venta directa basados en evidencia: origen, estado, sitios oficiales, mercados y cobertura.",
    people: en ? "Profiles of executives, founders, field leaders and distributors supported by published MLM Globe coverage." : "Perfiles de ejecutivos, fundadores, líderes de campo y distribuidores respaldados por cobertura publicada de MLM Globe.",
    markets: en ? "Countries with sourced direct selling company operations and MLM Globe coverage." : "Países con operaciones de compañías de venta directa documentadas y cobertura de MLM Globe.",
    rankings: en ? "Evidence-based rankings and data products from MLM Globe." : "Rankings y productos de datos basados en evidencia de MLM Globe.",
    partner: en ? "Partner Content at MLM Globe: labelled commercial formats kept separate from editorial coverage, and partner inquiries." : "Contenido Partner en MLM Globe: formatos comerciales etiquetados y separados de la cobertura editorial, y consultas.",
    search: en ? "Search MLM Globe news, companies, people and markets." : "Busca noticias, compañías, personas y mercados en MLM Globe.",
    authors: en ? "MLM Globe authors and their published coverage." : "Autores de MLM Globe y su cobertura publicada.",
    newsletter: en ? "Sign up for the MLM Globe English-edition newsletter." : "Suscríbete al boletín de la edición en español de MLM Globe.",
    about: t(lang).about_text,
    analysis: en ? "Analysis from MLM Globe on direct selling and network marketing, based on published, sourced reporting." : "Análisis de MLM Globe sobre venta directa y marketing multinivel, basado en reportajes publicados y con fuentes.",
    resources: en ? "Practical guides from MLM Globe for reading direct selling results and checking income claims." : "Guías prácticas de MLM Globe para leer resultados de venta directa y verificar afirmaciones de ingresos.",
  };
  if (lang === "pt") Object.assign(m, {
    news: "Últimas notícias verificadas de venda direta e marketing multinível da edição em português da MLM Globe.",
    companies: "Perfis de empresas de venda direta baseados em evidências: origem, situação, sites oficiais, mercados e cobertura.",
    people: "Perfis de executivos, fundadores, líderes de campo e distribuidores respaldados por cobertura publicada da MLM Globe.",
    markets: "Países com operações documentadas de empresas de venda direta e cobertura da MLM Globe.",
    rankings: "Rankings e produtos de dados baseados em evidências da MLM Globe.",
    partner: "Conteúdo de parceiro na MLM Globe: formatos comerciais identificados e separados da cobertura editorial, e contato comercial.",
    search: "Busque notícias, empresas, pessoas e mercados na MLM Globe.",
    authors: "Autores da MLM Globe e sua cobertura publicada.",
    newsletter: "Inscreva-se na newsletter da edição em português da MLM Globe.",
    analysis: "Análises da MLM Globe sobre venda direta e marketing multinível, baseadas em reportagens publicadas e com fontes.",
    resources: "Guias práticos da MLM Globe para ler resultados de venda direta e verificar alegações de renda.",
  });
  return m[s] ?? d.data?.page?.summary ?? t(lang).publication;
}

function SectionIndex() {
  const d = Route.useLoaderData();
  const { lang } = Route.useParams() as { lang: Lang };
  const search = Route.useSearch();
  const shell = parent.useLoaderData();
  const L = t(lang);
  const s = d.section;
  const base = path(lang, s);
  const qs = (o: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== "" && !(k === "page" && v === 1)) u.set(k, String(v));
    const x = u.toString();
    return x ? `${base}?${x}` : base;
  };

  if (s === "news") {
    const r = d.data;
    return (
      <>
        <PageHeader title={L.news} intro={descFor(lang, s, d)} />
        {(r.topics.length > 0 || r.formats.length > 1 || r.countries.length > 0) && (
          <form method="get" action={base} className="mb-10 flex flex-wrap items-end gap-4 rounded-md bg-surface p-4 text-sm font-semibold">
            {r.topics.length > 0 && <label className="flex flex-col">{L.topic}<select name="topic" defaultValue={search.topic ?? ""} className="field py-2"><option value="">{L.all}</option>{r.topics.map((x: any) => <option key={x.slug} value={x.slug}>{x.name}</option>)}</select></label>}
            {r.formats.length > 1 && <label className="flex flex-col">{L.format}<select name="format" defaultValue={search.format ?? ""} className="field py-2"><option value="">{L.all}</option>{r.formats.map((x: string) => <option key={x} value={x}>{L.formats_map[x as keyof typeof L.formats_map]}</option>)}</select></label>}
            {r.countries.length > 0 && <label className="flex flex-col">{L.markets}<select name="country" defaultValue={search.country ?? ""} className="field py-2"><option value="">{L.all}</option>{r.countries.map((x: any) => <option key={x.slug} value={x.slug}>{x.name}</option>)}</select></label>}
            <button className="btn-brand">{L.filter}</button>
          </form>
        )}
        {r.items.length ? (<div className="grid gap-10 lg:grid-cols-12"><div className="lg:col-span-8">{r.page === 1 && <div className="mb-10"><ArticleItem lang={lang} a={r.items[0]} size="lg" /></div>}<div className="divide-y divide-divider">{(r.page === 1 ? r.items.slice(1) : r.items).map((a: any) => <div key={a.slug} className="py-6 first:pt-0"><ArticleItem lang={lang} a={a} /></div>)}</div></div><aside className="hidden lg:col-span-4 lg:block"><div className="sticky top-24 rounded-md bg-surface p-6"><p className="eyebrow">{L.newsletter}</p><p className="font-display mt-2 text-xl text-brand">{L.newsletter_title}</p><a className="btn-brand mt-4" href={path(lang, "newsletter")}>{L.newsletter} →</a></div></aside></div>) : <Empty lang={lang} />}
        <Pager lang={lang} page={r.page} total={r.total} pageSize={r.pageSize} hrefFor={(p) => qs({ topic: search.topic, format: search.format, country: search.country, page: p })} />
      </>
    );
  }

  if (s === "analysis" || s === "resources") {
    const r = d.data;
    return (
      <>
        <PageHeader title={L[s]} intro={descFor(lang, s, d)} />
        <div className="divide-y divide-divider">{r.items.map((a: any) => <div key={a.slug} className="py-6 first:pt-0"><ArticleItem lang={lang} a={a} /></div>)}</div>
        <Pager lang={lang} page={r.page} total={r.total} pageSize={r.pageSize} hrefFor={(p) => qs({ page: p })} />
      </>
    );
  }

  if (s === "companies") {
    const r = d.data;
    return (
      <>
        <PageHeader title={L.companies} intro={descFor(lang, s, d)} />
        <form role="search" action={base} method="get" className="mb-4 flex w-full max-w-xl items-center gap-2">
          <input type="search" name="q" defaultValue={search.q ?? ""} maxLength={100} placeholder={lang === "es" ? "Buscar empresas..." : "Search companies..."} aria-label={lang === "es" ? "Buscar empresas" : "Search companies"} className="h-11 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-base" />
          <button type="submit" className="h-11 rounded-md bg-brand px-4 text-sm font-semibold text-brand-foreground">{lang === "es" ? "Buscar" : "Search"}</button>
          {search.q ? <a href={base} className="text-sm text-brand underline">{lang === "es" ? "Limpiar" : "Clear"}</a> : null}
        </form>
        {r.items.length > 0 || search.letter ? (
          <nav aria-label="A–Z" className="mb-8 flex flex-wrap gap-1 rounded-md bg-surface p-3 text-sm font-semibold [&>a]:grid [&>a]:h-8 [&>a]:min-w-8 [&>a]:place-items-center [&>a]:rounded [&>a]:px-2 [&>a:hover]:bg-background">
            <a href={base} className={!search.letter ? "font-semibold text-brand" : "text-brand"}>{L.all}</a>
            {"abcdefghijklmnopqrstuvwxyz".split("").map((c) => <a key={c} href={qs({ letter: c })} aria-current={search.letter === c ? "page" : undefined} className={search.letter === c ? "font-semibold text-brand" : "text-brand"}>{c.toUpperCase()}</a>)}
          </nav>
        ) : null}
        {r.items.length ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {r.items.map((c: any) => (
              <li key={c.slug}>
                <a href={path(lang, "companies", c.slug)} className="card-link flex h-full items-start gap-4">
                  <Initials name={c.trade_name ?? c.legal_name} />
                  <span className="min-w-0"><span className="font-display block text-xl text-brand">{c.trade_name ?? c.legal_name}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{[c.category, c.origin_country_iso].filter(Boolean).join(" · ")}</span></span>
                </a>
              </li>
            ))}
          </ul>
        ) : search.q ? <p className="py-10 text-muted-foreground">{lang === "es" ? "No se encontraron empresas." : "No companies found."}</p> : <Empty lang={lang} />}
        <Pager lang={lang} page={r.page} total={r.total} pageSize={r.pageSize} hrefFor={(p) => qs({ letter: search.letter, q: search.q, page: p })} />
      </>
    );
  }

  if (s === "people") {
    const r = d.data;
    return (
      <>
        <PageHeader title={L.people} intro={descFor(lang, s, d)} />
        {r.items.length ? (
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {r.items.map((p: any) => (
              <li key={p.slug}>
                <a href={path(lang, "people", p.slug)} className="card-link flex h-full items-center gap-4">
                  <Initials name={p.full_name} />
                  <span className="min-w-0"><span className="font-display block text-lg text-brand">{p.full_name}</span>
                  <span className="eyebrow mt-1 block">{L.person_types[p.person_type as keyof typeof L.person_types]}</span></span>
                </a>
              </li>
            ))}
          </ul>
        ) : <Empty lang={lang} />}
        <Pager lang={lang} page={r.page} total={r.total} pageSize={r.pageSize} hrefFor={(p) => qs({ type: search.type, page: p })} />
      </>
    );
  }

  if (s === "markets") {
    const items = d.data.items as any[];
    return (
      <>
        <PageHeader title={L.markets} intro={descFor(lang, s, d)} />
        {items.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {items.map((c) => <li key={c.iso_code}><a className="card-link flex items-center justify-between gap-3" href={path(lang, "markets", lang !== "es" ? c.slug_en : c.slug_es)}><span className="font-display text-lg text-brand">{lang !== "es" ? c.name_en : c.name_es}</span><span className="rounded bg-surface px-2 py-0.5 text-xs font-bold text-muted-foreground">{c.iso_code}</span></a></li>)}
          </ul>
        ) : <Empty lang={lang} />}
      </>
    );
  }

  if (s === "rankings") {
    return (
      <>
        <PageHeader title={L.rankings} intro={descFor(lang, s, d)} />
        <RankingsHub lang={lang} editions={d.data.items as any[]} />
      </>
    );
  }

  if (s === "partner") {
    const r = d.data;
    return (
      <>
        <PageHeader title={L.partner} intro={L.partner_intro} kicker={<PartnerLabel lang={lang} />} />
        <p className="mb-10 max-w-3xl rounded-md border-l-4 border-burgundy bg-surface p-5 text-base">{L.partner_rules}</p>
        <h2 className="font-display mb-3 text-2xl text-brand">{L.formats}</h2>
        <ul className="mb-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.values(L.partner_types).map((v, i) => <li key={v} className="flex items-center gap-3 rounded-md border border-divider p-4"><span className="font-display text-2xl text-burgundy">{String(i + 1).padStart(2, "0")}</span><span className="font-semibold text-brand">{v}</span></li>)}</ul>
        {r.items.length > 0 && (
          <>
            <h2 className="font-display mb-3 text-2xl text-brand">{L.partner_archive}</h2>
            <ul className="mb-10 divide-y divide-divider border-y border-divider">
              {r.items.map((a: any) => (
                <li key={a.slug} className="py-3">
                  <p className="text-xs uppercase tracking-[0.12em] text-partner-foreground">{L.partner_content} · {L.partner_types[a.partner_type as keyof typeof L.partner_types]}</p>
                  <a href={path(lang, "partner", a.slug)} className="text-lg hover:text-burgundy">{a.title}</a>
                </li>
              ))}
            </ul>
          </>
        )}
        <div id="inquiry" className="rounded-md border border-divider bg-surface p-6 sm:p-10"><h2 className="font-display mb-3 text-3xl text-brand">{L.inquiry_title}</h2>
        {shell.settings.contact_partnerships && <p className="mb-4 text-sm">{L.footer_contact}: <a className="text-brand underline" href={`mailto:${shell.settings.contact_partnerships}`}>{shell.settings.contact_partnerships}</a></p>}
        <InquiryForm lang={lang} enabled={shell.settings.forms_enabled} countries={r.countries} /></div>
      </>
    );
  }

  if (s === "search") {
    const r = d.data;
    const typeLabel: Record<string, string> = { article: L.type_article, company: L.type_company, person: L.type_person, market: L.type_market };
    const hrefFor = (k: string, x: any) => k === "article" ? path(lang, "news", x.slug) : k === "company" ? path(lang, "companies", x.slug) : k === "person" ? path(lang, "people", x.slug) : path(lang, "markets", lang !== "es" ? x.slug_en : x.slug_es);
    const nameFor = (k: string, x: any) => k === "article" ? x.title : k === "company" ? (x.trade_name ?? x.legal_name) : k === "person" ? x.full_name : (lang !== "es" ? x.name_en : x.name_es);
    const groups = r.groups ? Object.entries(r.groups as Record<string, any[]>).filter(([, v]) => v.length) : [];
    return (
      <>
        <PageHeader title={L.search} intro={L.search_hint} />
        <form method="get" action={base} role="search" className="mb-10 flex flex-wrap items-end gap-3 rounded-md bg-surface p-5 text-sm font-semibold">
          <label className="flex flex-1 flex-col text-sm">{L.search_label}<input name="q" type="search" defaultValue={search.q ?? ""} maxLength={80} minLength={2} className="field" /></label>
          <label className="flex flex-col text-sm">{L.all_types}<select name="type" defaultValue={r.type} className="field"><option value="all">{L.all_types}</option>{Object.entries(typeLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <button className="btn-brand">{L.search_btn}</button>
        </form>
        <div aria-live="polite">
          {search.q !== undefined && r.groups === null && <p className="text-muted-foreground">{L.query_short}</p>}
          {r.groups && !groups.length && <EmptyState title={L.no_results} text={L.search_hint} />}
          {groups.map(([k, v]) => (
            <section key={k} className="mb-8">
              <h2 className="mb-3 border-b-2 border-brand pb-2 text-sm font-bold uppercase tracking-[0.14em] text-brand">{typeLabel[k]} <span className="text-muted-foreground">({v.length})</span></h2>
              <ul className="divide-y divide-divider">
                {v.map((x) => <li key={x.slug ?? x.iso_code} className="py-3 text-lg"><span className="mr-2 text-xs uppercase text-muted-foreground">{typeLabel[k]}</span><a className="hover:text-burgundy" href={hrefFor(k, x)}>{nameFor(k, x)}</a></li>)}
              </ul>
            </section>
          ))}
        </div>
      </>
    );
  }

  if (s === "authors") {
    return (
      <>
        <PageHeader title={L.authors} intro={descFor(lang, s, d)} />
        <ul className="grid gap-4 sm:grid-cols-2">{d.data.items.map((a: any) => <li key={a.slug}><a className="font-display text-lg text-brand hover:text-burgundy" href={path(lang, "authors", a.slug)}>{a.display_name}</a>{a.credentials && <p className="text-sm text-muted-foreground">{a.credentials}</p>}</li>)}</ul>
      </>
    );
  }

  if (s === "newsletter") {
    return (
      <>
        <PageHeader title={L.newsletter_title} intro={L.newsletter_text} kicker={L.newsletter} />
        <div className="max-w-xl rounded-md border border-divider bg-surface p-6 sm:p-10"><NewsletterForm lang={lang} enabled={shell.settings.forms_enabled} /></div>
      </>
    );
  }

  // Institutional pages.
  const page = d.data?.page;
  const contacts = s === "contact" ? ([
    [lang !== "es" ? "Editorial" : "Redacción", shell.settings.contact_editorial],
    [L["corrections-policy"].split(" ")[0] === "Corrections" ? "Corrections" : "Correcciones", shell.settings.contact_corrections],
    [lang !== "es" ? "Partnerships" : "Alianzas comerciales", shell.settings.contact_partnerships],
  ].filter(([, v]) => v) as [string, string][]) : [];
  return (
    <div className="grid gap-12 lg:grid-cols-12">
    <article className="min-w-0 lg:col-span-8">
      <PageHeader title={page?.title ?? L[s]} intro={page?.summary ?? null} kicker="MLM Globe" />
      {s === "about" && !page && <p className="prose-article">{L.about_text}</p>}
      {page ? <div className="prose-article" dangerouslySetInnerHTML={{ __html: page.body_html }} /> : s !== "about" && <EmptyState eyebrow={L.coming_soon} title={L.policy_pending} />}
      {contacts.length > 0 && (
        <dl className="mt-8 divide-y divide-divider rounded-md border border-divider text-sm [&>div]:px-4 [&>div]:py-3">
          {contacts.map(([k, v]) => <div key={k} className="grid grid-cols-3 py-2"><dt className="text-muted-foreground">{k}</dt><dd className="col-span-2"><a className="text-brand underline" href={`mailto:${v}`}>{v}</a></dd></div>)}
        </dl>
      )}
      {page?.version && <p className="mt-8 text-xs text-muted-foreground">v{page.version}</p>}
    </article>
    <aside className="lg:col-span-4 lg:pt-16">
      <nav aria-label="MLM Globe" className="rounded-md bg-surface p-6">
        <p className="eyebrow mb-3">{L.how_we_work}</p>
        <ul className="space-y-2 text-sm font-semibold">
          {(["about", "editorial-policy", "sources-verification", "corrections-policy", "partner-policy", "contact", "privacy", "terms"] as Section[]).map((k) => (
            <li key={k}><a href={path(lang, k)} aria-current={k === s ? "page" : undefined} className="text-brand hover:text-burgundy aria-[current=page]:text-burgundy">{L[k]}</a></li>
          ))}
        </ul>
      </nav>
    </aside>
    </div>
  );
}

// Keep SEGMENTS referenced for tree-shaking clarity of the route contract.
void SEGMENTS;
