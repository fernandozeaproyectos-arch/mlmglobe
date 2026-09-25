import { createFileRoute, getRouteApi, notFound } from "@tanstack/react-router";
import { z } from "zod";
import {
  getInstitutional, listAuthors, listCompanies, listMarkets, listNews, listPartner, listPeople, listRankings, searchSite,
} from "@/lib/public/public.functions";
import { PAGE_KEY, path, SEGMENTS, t, type Lang, type Section } from "@/lib/public/i18n";
import { breadcrumb, seo } from "@/lib/public/seo";
import { ArticleItem, Empty, PageHeader, Pager, PartnerLabel } from "@/components/site/Parts";
import { InquiryForm, NewsletterForm } from "@/components/site/Forms";
import { ErrorBody, NotFoundBody } from "@/components/site/NotFound";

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

type Loaded = { section: Section; origin: string; alternate: string | null; data: any; noindex: boolean; filtered: boolean };

export const Route = createFileRoute("/$lang/$section/")({
  validateSearch: Search,
  loaderDeps: ({ search }) => search,
  loader: async ({ params, context, deps, parentMatchPromise }): Promise<Loaded> => {
    const lang = params.lang as Lang;
    const section = (context as { section: Section }).section;
    const other: Lang = lang === "en" ? "es" : "en";
    const shell = await parentMatchPromise.then(async (m) => {
      // $lang/$section has no loader; climb to /$lang for the shell.
      const p = await (m as any).parentMatchPromise?.catch?.(() => null);
      return p?.loaderData ?? null;
    }).catch(() => null);
    const origin: string = shell?.origin ?? "";
    const page = deps.page ?? 1;
    const filtered = !!(deps.topic || deps.format || deps.country || deps.letter || (deps.type && deps.type !== "all") || page > 1);
    const alt = path(other, section);
    switch (section) {
      case "news": return { section, origin, alternate: alt, filtered, noindex: filtered, data: await listNews({ data: { lang, page, topic: deps.topic, format: deps.format, country: deps.country } }) };
      case "companies": return { section, origin, alternate: alt, filtered, noindex: filtered, data: await listCompanies({ data: { page, letter: deps.letter } }) };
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
      case "data": throw notFound();
      default: {
        const key = PAGE_KEY[section] as any;
        const r = await getInstitutional({ data: { lang, key } });
        const published = !!r.page || section === "about";
        const bothPublished = section === "about" ? true : !!r.page && r.counterpartPublished;
        return { section, origin, alternate: bothPublished ? alt : null, filtered: false, noindex: !published, data: r };
      }
    }
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return {};
    const lang = params.lang as Lang;
    const L = t(lang);
    const s = loaderData.section;
    const other = lang === "en" ? "es" : "en";
    const inst = s !== "news" && loaderData.data?.page?.title;
    const title = `${inst || (s === "rankings" && loaderData.noindex ? `${L.rankings} — ${L.coming_soon}` : L[s])} | MLM Globe`;
    const description = descFor(lang, s, loaderData);
    const self = path(lang, s);
    return seo({
      origin: loaderData.origin, lang, title, description, path: self, noindex: loaderData.noindex,
      alternates: loaderData.alternate ? (lang === "en" ? { en: self, es: path(other, s) } : { en: path(other, s), es: self }) : null,
      jsonLd: loaderData.noindex ? [] : [breadcrumb(loaderData.origin, [{ name: L.home, path: `/${lang}/` }, { name: L[s], path: self }])],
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
  };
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
          <form method="get" action={base} className="mb-8 flex flex-wrap items-end gap-4 text-sm">
            {r.topics.length > 0 && <label className="flex flex-col">{L.topic}<select name="topic" defaultValue={search.topic ?? ""} className="mt-1 border border-input bg-card px-2 py-1.5"><option value="">{L.all}</option>{r.topics.map((x: any) => <option key={x.slug} value={x.slug}>{x.name}</option>)}</select></label>}
            {r.formats.length > 1 && <label className="flex flex-col">{L.format}<select name="format" defaultValue={search.format ?? ""} className="mt-1 border border-input bg-card px-2 py-1.5"><option value="">{L.all}</option>{r.formats.map((x: string) => <option key={x} value={x}>{L.formats_map[x as keyof typeof L.formats_map]}</option>)}</select></label>}
            {r.countries.length > 0 && <label className="flex flex-col">{L.markets}<select name="country" defaultValue={search.country ?? ""} className="mt-1 border border-input bg-card px-2 py-1.5"><option value="">{L.all}</option>{r.countries.map((x: any) => <option key={x.slug} value={x.slug}>{x.name}</option>)}</select></label>}
            <button className="bg-ink px-3 py-1.5 text-ink-foreground hover:bg-accent">{L.filter}</button>
          </form>
        )}
        {r.items.length ? <div className="grid gap-8 divide-y divide-divider">{r.items.map((a: any) => <div key={a.slug} className="pt-8 first:pt-0"><ArticleItem lang={lang} a={a} /></div>)}</div> : <Empty lang={lang} />}
        <Pager lang={lang} page={r.page} total={r.total} pageSize={r.pageSize} hrefFor={(p) => qs({ topic: search.topic, format: search.format, country: search.country, page: p })} />
      </>
    );
  }

  if (s === "companies") {
    const r = d.data;
    return (
      <>
        <PageHeader title={L.companies} intro={descFor(lang, s, d)} />
        {r.items.length > 0 || search.letter ? (
          <nav aria-label="A–Z" className="mb-6 flex flex-wrap gap-2 text-sm">
            <a href={base} className={!search.letter ? "font-semibold text-ink" : "text-accent"}>{L.all}</a>
            {"abcdefghijklmnopqrstuvwxyz".split("").map((c) => <a key={c} href={qs({ letter: c })} aria-current={search.letter === c ? "page" : undefined} className={search.letter === c ? "font-semibold text-ink" : "text-accent"}>{c.toUpperCase()}</a>)}
          </nav>
        ) : null}
        {r.items.length ? (
          <ul className="divide-y divide-divider border-y border-divider">
            {r.items.map((c: any) => (
              <li key={c.slug} className="flex items-baseline justify-between gap-4 py-3">
                <a href={path(lang, "companies", c.slug)} className="font-display text-lg text-ink hover:text-accent">{c.trade_name ?? c.legal_name}</a>
                <span className="text-sm text-muted-foreground">{[c.category, c.origin_country_iso].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        ) : <Empty lang={lang} />}
        <Pager lang={lang} page={r.page} total={r.total} pageSize={r.pageSize} hrefFor={(p) => qs({ letter: search.letter, page: p })} />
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
              <li key={p.slug} className="border-t border-divider pt-3">
                <a href={path(lang, "people", p.slug)} className="font-display text-lg text-ink hover:text-accent">{p.full_name}</a>
                <p className="text-sm text-muted-foreground">{L.person_types[p.person_type as keyof typeof L.person_types]}</p>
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
          <ul className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((c) => <li key={c.iso_code}><a className="text-base hover:text-accent" href={path(lang, "markets", lang === "en" ? c.slug_en : c.slug_es)}>{lang === "en" ? c.name_en : c.name_es}</a></li>)}
          </ul>
        ) : <Empty lang={lang} />}
      </>
    );
  }

  if (s === "rankings") {
    const items = d.data.items as any[];
    if (!items.length) {
      return (
        <section className="max-w-2xl py-6">
          <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">{L.coming_soon}</p>
          <h1 className="font-display mt-2 text-4xl text-ink">{L.rankings}</h1>
          <p className="mt-4 text-lg text-muted-foreground">{L.rankings_soon_text}</p>
        </section>
      );
    }
    return (
      <>
        <PageHeader title={L.rankings} intro={descFor(lang, s, d)} />
        <ul className="divide-y divide-divider border-y border-divider">
          {items.map((r) => (
            <li key={r.slug} className="py-4">
              <a href={path(lang, "data", r.slug)} className="font-display text-xl text-ink hover:text-accent">{lang === "en" ? r.title_en : r.title_es}</a>
              <p className="text-sm text-muted-foreground">{lang === "en" ? r.methodology_name_en : r.methodology_name_es}{r.cutoff_date ? ` · ${L.cutoff}: ${r.cutoff_date}` : ""}</p>
            </li>
          ))}
        </ul>
      </>
    );
  }

  if (s === "partner") {
    const r = d.data;
    return (
      <>
        <PageHeader title={L.partner} intro={L.partner_intro} kicker={<PartnerLabel lang={lang} />} />
        <p className="mb-8 max-w-2xl border-l-2 border-ink pl-4 text-sm">{L.partner_rules}</p>
        <h2 className="font-display mb-3 text-2xl text-ink">{L.formats}</h2>
        <ul className="mb-10 grid gap-2 text-sm sm:grid-cols-2">{Object.values(L.partner_types).map((v) => <li key={v}>· {v}</li>)}</ul>
        {r.items.length > 0 && (
          <>
            <h2 className="font-display mb-3 text-2xl text-ink">{L.partner_archive}</h2>
            <ul className="mb-10 divide-y divide-divider border-y border-divider">
              {r.items.map((a: any) => (
                <li key={a.slug} className="py-3">
                  <p className="text-xs uppercase tracking-[0.12em] text-partner-foreground">{L.partner_content} · {L.partner_types[a.partner_type as keyof typeof L.partner_types]}</p>
                  <a href={path(lang, "partner", a.slug)} className="text-lg hover:text-accent">{a.title}</a>
                </li>
              ))}
            </ul>
          </>
        )}
        <h2 className="font-display mb-3 text-2xl text-ink">{L.inquiry_title}</h2>
        {shell.settings.contact_partnerships && <p className="mb-4 text-sm">{L.footer_contact}: <a className="text-accent underline" href={`mailto:${shell.settings.contact_partnerships}`}>{shell.settings.contact_partnerships}</a></p>}
        <InquiryForm lang={lang} enabled={shell.settings.forms_enabled} countries={r.countries} />
      </>
    );
  }

  if (s === "search") {
    const r = d.data;
    const typeLabel: Record<string, string> = { article: L.type_article, company: L.type_company, person: L.type_person, market: L.type_market };
    const hrefFor = (k: string, x: any) => k === "article" ? path(lang, "news", x.slug) : k === "company" ? path(lang, "companies", x.slug) : k === "person" ? path(lang, "people", x.slug) : path(lang, "markets", lang === "en" ? x.slug_en : x.slug_es);
    const nameFor = (k: string, x: any) => k === "article" ? x.title : k === "company" ? (x.trade_name ?? x.legal_name) : k === "person" ? x.full_name : (lang === "en" ? x.name_en : x.name_es);
    const groups = r.groups ? Object.entries(r.groups as Record<string, any[]>).filter(([, v]) => v.length) : [];
    return (
      <>
        <PageHeader title={L.search} />
        <form method="get" action={base} role="search" className="mb-8 flex flex-wrap items-end gap-3">
          <label className="flex flex-1 flex-col text-sm">{L.search_label}<input name="q" type="search" defaultValue={search.q ?? ""} maxLength={80} minLength={2} className="mt-1 border border-input bg-card px-3 py-2" /></label>
          <label className="flex flex-col text-sm">{L.all_types}<select name="type" defaultValue={r.type} className="mt-1 border border-input bg-card px-2 py-2"><option value="all">{L.all_types}</option>{Object.entries(typeLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <button className="bg-ink px-4 py-2 text-sm text-ink-foreground hover:bg-accent">{L.search_btn}</button>
        </form>
        <div aria-live="polite">
          {search.q !== undefined && r.groups === null && <p className="text-muted-foreground">{L.query_short}</p>}
          {r.groups && !groups.length && <p className="text-muted-foreground">{L.no_results}</p>}
          {groups.map(([k, v]) => (
            <section key={k} className="mb-8">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-ink">{typeLabel[k]}</h2>
              <ul className="divide-y divide-divider border-y border-divider">
                {v.map((x) => <li key={x.slug ?? x.iso_code} className="py-2"><span className="mr-2 text-xs uppercase text-muted-foreground">{typeLabel[k]}</span><a className="hover:text-accent" href={hrefFor(k, x)}>{nameFor(k, x)}</a></li>)}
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
        <ul className="grid gap-4 sm:grid-cols-2">{d.data.items.map((a: any) => <li key={a.slug}><a className="font-display text-lg text-ink hover:text-accent" href={path(lang, "authors", a.slug)}>{a.display_name}</a>{a.credentials && <p className="text-sm text-muted-foreground">{a.credentials}</p>}</li>)}</ul>
      </>
    );
  }

  if (s === "newsletter") {
    return (
      <>
        <PageHeader title={L.newsletter_title} intro={L.newsletter_text} />
        <NewsletterForm lang={lang} enabled={shell.settings.forms_enabled} />
      </>
    );
  }

  // Institutional pages.
  const page = d.data?.page;
  const contacts = s === "contact" ? ([
    [lang === "en" ? "Editorial" : "Redacción", shell.settings.contact_editorial],
    [L["corrections-policy"].split(" ")[0] === "Corrections" ? "Corrections" : "Correcciones", shell.settings.contact_corrections],
    [lang === "en" ? "Partnerships" : "Alianzas comerciales", shell.settings.contact_partnerships],
  ].filter(([, v]) => v) as [string, string][]) : [];
  return (
    <article className="max-w-3xl">
      <PageHeader title={page?.title ?? L[s]} intro={page?.summary ?? null} />
      {s === "about" && !page && <p className="prose-article">{L.about_text}</p>}
      {page ? <div className="prose-article" dangerouslySetInnerHTML={{ __html: page.body_html }} /> : s !== "about" && <p className="text-muted-foreground">{L.policy_pending}</p>}
      {contacts.length > 0 && (
        <dl className="mt-8 divide-y divide-divider border-y border-divider text-sm">
          {contacts.map(([k, v]) => <div key={k} className="grid grid-cols-3 py-2"><dt className="text-muted-foreground">{k}</dt><dd className="col-span-2"><a className="text-accent underline" href={`mailto:${v}`}>{v}</a></dd></div>)}
        </dl>
      )}
      {page?.version && <p className="mt-8 text-xs text-muted-foreground">v{page.version}</p>}
    </article>
  );
}

// Keep SEGMENTS referenced for tree-shaking clarity of the route contract.
void SEGMENTS;
