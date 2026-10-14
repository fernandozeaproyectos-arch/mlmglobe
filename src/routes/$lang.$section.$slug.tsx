import type { ReactNode } from "react";
import { coverUrl } from "@/lib/public/seo";
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { getArticle, getAuthor, getCompany, getEdition, getMarket, getPerson } from "@/lib/public/public.functions";
import { fmtDate, othersFor, path, t, type Lang, type Section } from "@/lib/public/i18n";
import { breadcrumb, clip, publisher, seo, stripHtml } from "@/lib/public/seo";
import { ArticleByline, DefList, Initials, PageHeader, PartnerLabel, SectionTitle, SourceList } from "@/components/site/Parts";
import { ErrorBody, NotFoundBody } from "@/components/site/NotFound";
import { FinancialBlock } from "@/components/site/Rankings";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Loaded = { section: Section; origin: string; data: any; alternate: Partial<Record<Lang, string>> | null };

export const Route = createFileRoute("/$lang/$section/$slug")({
  loader: async ({ params, context, parentMatchPromise }): Promise<Loaded> => {
    const lang = params.lang as Lang;
    const section = (context as { section: Section }).section;
    const slug = params.slug;
    if (!/^[a-z0-9-]{1,200}$/.test(slug)) throw notFound();
    const origin: string = ((await parentMatchPromise) as any)?.loaderData?.origin ?? "";
    let data: any = null;
    let alternate: Partial<Record<Lang, string>> | null = null;
    switch (section) {
      case "news": case "partner":
        data = await getArticle({ data: { lang, slug, partner: section === "partner" } });
        if (data && "redirectTo" in data) throw redirect({ href: path(lang, section, data.redirectTo), statusCode: 301 });
        if (data?.counterparts?.length) alternate = Object.fromEntries(data.counterparts.filter((c: { lang: string }) => ["en", "es", "pt"].includes(c.lang)).map((c: { lang: string; slug: string }) => [c.lang, path(c.lang as Lang, section, c.slug)]));
        break;
      case "companies": data = await getCompany({ data: { lang, slug } }); if (data) alternate = othersFor(lang, (l) => path(l, section, slug)); break;
      case "people": data = await getPerson({ data: { lang, slug } }); if (data) alternate = othersFor(lang, (l) => path(l, section, slug)); break;
      case "authors": data = await getAuthor({ data: { lang, slug } }); if (data) alternate = othersFor(lang, (l) => path(l, section, slug)); break;
      case "data": data = await getEdition({ data: { slug } }); if (data) alternate = othersFor(lang, (l) => path(l, section, slug)); break;
      case "markets":
        data = await getMarket({ data: { lang, slug } });
        if (data) alternate = othersFor(lang, (l) => path(l, section, l === "es" ? data.country.slug_es : data.country.slug_en));
        break;
      default: throw notFound();
    }
    if (!data) throw notFound();
    return { section, origin, data, alternate };
  },
  head: ({ loaderData, params, matches }) => {
    if (!loaderData) return { meta: [{ title: "Not found | MLM Globe" }, { name: "robots", content: "noindex" }] };
    const lang = params.lang as Lang;
    const L = t(lang);
    const origin = loaderData.origin; void matches;
    const s = loaderData.section;
    const d = loaderData.data;
    const self = path(lang, s, params.slug);
    const alternates = loaderData.alternate;
    const crumbs = [{ name: L.home, path: `/${lang}` }, { name: L[s === "data" ? "rankings" : s], path: path(lang, s === "data" ? "rankings" : s) }];
    if (s === "news" || s === "partner") {
      const a = d.article;
      const description = clip(a.dek || stripHtml(a.body_html));
      const ld: object[] = [breadcrumb(origin, [...crumbs, { name: a.title, path: self }])];
      if (s === "news") ld.push({
        "@context": "https://schema.org", "@type": "NewsArticle", headline: a.title, description, inLanguage: lang,
        datePublished: a.published_at, dateModified: a.updated_at ?? a.published_at, mainEntityOfPage: `${origin}${self}`,
        author: a.author_name ? { "@type": "Person", name: a.author_name, ...(a.author_slug ? { url: `${origin}${path(lang, "authors", a.author_slug)}` } : {}) } : undefined,
        publisher: publisher(origin, "MLM Globe"),
      });
      const image = a.image_path ? coverUrl(lang, a.slug, a.image_path, origin) : null;
      if (image && s === "news") (ld[1] as Record<string, unknown>)["image"] = image;
      return seo({ origin, lang, title: `${a.title} | MLM Globe`, description, path: self, ogType: "article", alternates, largePreview: true, jsonLd: ld, image });
    }
    const name = s === "companies" ? (d.company.trade_name ?? d.company.legal_name)
      : s === "people" ? d.person.full_name : s === "authors" ? d.author.display_name
      : s === "markets" ? (lang !== "es" ? d.country.name_en : d.country.name_es) : (lang !== "es" ? d.edition.title_en : d.edition.title_es);
    const description = clip(
      s === "companies" ? `${name}: ${lang === "pt" ? "perfil documentado — origem, situação, sites oficiais, mercados e cobertura da MLM Globe." : lang !== "es" ? "sourced company profile — origin, status, official websites, markets and MLM Globe coverage." : "perfil documentado — origen, estado, sitios oficiales, mercados y cobertura de MLM Globe."}`
      : s === "people" ? stripHtml(lang !== "es" ? d.person.biography_en : d.person.biography_es) || `${name} — ${L.person_types[d.person.person_type as keyof typeof L.person_types]}.`
      : s === "authors" ? stripHtml(lang !== "es" ? d.author.bio_en : d.author.bio_es) || `${name} — MLM Globe.`
      : s === "markets" ? `${name}: ${lang === "pt" ? "operações de empresas de venda direta e cobertura." : lang !== "es" ? "direct selling company operations and coverage." : "operaciones de compañías de venta directa y cobertura."}`
      : (lang !== "es" ? d.edition.methodology_description_en : d.edition.methodology_description_es),
    );
    const ld: object[] = [breadcrumb(origin, [...crumbs, { name, path: self }])];
    if (s === "companies") ld.push({ "@context": "https://schema.org", "@type": "Organization", name, ...(d.company.legal_name ? { legalName: d.company.legal_name } : {}), ...(d.company.founded_year ? { foundingDate: String(d.company.founded_year) } : {}), url: `${origin}${self}` });
    if (s === "people" || s === "authors") ld.push({ "@context": "https://schema.org", "@type": "Person", name, url: `${origin}${self}` });
    return seo({ origin, lang, title: `${name} | MLM Globe`, description, path: self, ogType: s === "people" || s === "authors" ? "profile" : "website", alternates, jsonLd: ld, noindex: s === "companies" && coMinimal(d), keepCanonical: true });
  },
  component: Detail,
  notFoundComponent: NotFoundBody,
  errorComponent: ErrorBody,
});

const cName = (c: any) => c?.trade_name ?? c?.legal_name;
const coInitials = (n: string) => { const w: string[] = n.split(/[^A-Za-z0-9]+/).filter(Boolean); const a = w[0] ?? "", b = w[1] ?? ""; if (!a) return "?"; return (a.length === 2 ? a : b ? a.charAt(0) + b.charAt(0) : a.slice(0, 2)).toUpperCase(); };
/** Public, evidence-backed data points beyond trade name and website. */
const coExtras = (d: any) => d.facts.filter((f: any) => !["trade_name", "legal_name", "website", "official_website"].includes(f.field_key)).length
  + (d.origin ? 1 : 0) + (d.company.founded_year ? 1 : 0) + (d.parent ? 1 : 0) + d.markets.length + d.people.length + (d.financial ? 1 : 0) + d.rankings.length;
const coMinimal = (d: any) => { const x = coExtras(d); return !(x >= 2 || (d.articles.length >= 1 && x >= 1)); };

function ArticleList({ lang, items }: { lang: Lang; items: any[] }) {
  if (!items.length) return null;
  return (
    <ul className="divide-y divide-divider border-y border-divider">
      {items.map((a) => <li key={a.slug} className="flex items-baseline justify-between gap-4 py-2"><a className="hover:text-burgundy" href={path(lang, "news", a.slug)}>{a.title}</a><time className="shrink-0 text-xs text-muted-foreground" dateTime={a.published_at}>{fmtDate(a.published_at, lang)}</time></li>)}
    </ul>
  );
}

function Detail() {
  const { section: s, data: d, alternate } = Route.useLoaderData();
  const { lang } = Route.useParams() as { lang: Lang };
  const L = t(lang);

  if (s === "news" || s === "partner") {
    const a = d.article;
    return (
      <article className="mx-auto max-w-3xl pt-4">
        {s === "partner" && <div className="mb-4"><PartnerLabel lang={lang} /><p className="mt-2 border border-partner bg-partner px-3 py-2 text-sm text-partner-foreground">{a.partner_disclosure || L.partner_disclosure}</p></div>}
        <p className="eyebrow">{L.formats_map[a.format as keyof typeof L.formats_map]}</p>
        <h1 className="font-display mt-3 text-4xl leading-[1.1] text-brand sm:text-6xl">{a.title}</h1>
        {a.dek && <p className="mt-5 text-xl leading-relaxed text-foreground/80 sm:text-2xl">{a.dek}</p>}
         <div className="mt-6 border-y border-divider py-4 text-sm text-muted-foreground">
           <ArticleByline lang={lang} authorName={a.author_name} authorSlug={a.author_slug} sources={d.sources} />
           <p className="mt-2">
          {L.published} <time dateTime={a.published_at}>{fmtDate(a.published_at, lang)}</time>
          {a.updated_at && a.updated_at !== a.published_at && <> · {L.updated} <time dateTime={a.updated_at}>{fmtDate(a.updated_at, lang)}</time></>}
          {alternate && Object.keys(alternate).length > 0 && <> · {L.read_in} {Object.entries(alternate).map(([l, h], i) => <span key={l}>{i > 0 && ", "}<a className="text-brand underline" href={h} hrefLang={l}>{({ en: "English", es: "Español", pt: "Português" } as Record<string, string>)[l] ?? l}</a></span>)}</>}
           </p>
         </div>
        {a.image_path && (
          <figure className="mt-8">
            <img src={coverUrl(lang, a.slug, a.image_path)} alt={a.image_alt ?? ""} width={a.image_width ?? undefined} height={a.image_height ?? undefined} className="h-auto w-full rounded-sm border border-divider object-cover" />
            {/^(wm|ov)\|/.test(a.image_caption ?? "") ? <CommonsCredit caption={a.image_caption} credit={a.image_credit ?? ""} lang={lang} /> : (a.image_caption || a.image_credit) && (
              <figcaption className="mt-2 text-sm text-muted-foreground">
                {a.image_caption}{a.image_caption && a.image_credit && " · "}{a.image_credit && <span>{a.image_credit}</span>}
              </figcaption>
            )}
          </figure>
        )}
        <div className="prose-article mt-8 " dangerouslySetInnerHTML={{ __html: a.body_html }} />
        {d.corrections.length > 0 && (
          <section className="mt-12 rounded-md border-l-4 border-burgundy bg-surface p-5"><h2 className="font-display text-xl text-brand">{L.corrections}</h2>
            <ul className="mt-2 space-y-2 text-sm">{d.corrections.map((c: any, i: number) => <li key={i}><time className="text-muted-foreground" dateTime={c.corrected_at}>{fmtDate(c.corrected_at, lang)}</time> — {c.correction_text}</li>)}</ul></section>
        )}
        {d.sources.length > 0 && <section className="mt-12 border-t-2 border-brand pt-5"><h2 className="mb-4 text-sm font-bold uppercase tracking-[0.14em] text-brand">{L.sources}</h2><SourceList items={d.sources} /></section>}
        {(d.companies.length > 0 || d.people.length > 0 || d.topics.length > 0 || d.countries.length > 0) && (
          <section className="mt-8 flex flex-wrap gap-2 text-sm">
            {d.companies.map((c: any) => <a key={c.slug} className="chip" href={path(lang, "companies", c.slug)}>{cName(c)}</a>)}
            {d.people.map((p: any) => <a key={p.person_slug} className="chip" href={path(lang, "people", p.person_slug)}>{p.full_name}</a>)}
            {d.countries.map((c: any) => <a key={c.iso_code} className="chip" href={path(lang, "markets", lang !== "es" ? c.slug_en : c.slug_es)}>{lang !== "es" ? c.name_en : c.name_es}</a>)}
            {d.topics.map((x: any) => <a key={x.slug_en} className="chip" href={`${path(lang, "news")}?topic=${lang !== "es" ? x.slug_en : x.slug_es}`}>{lang !== "es" ? x.name_en : x.name_es}</a>)}
          </section>
        )}
        {d.related?.length > 0 && <section className="mt-12"><SectionTitle>{L.related}</SectionTitle><ArticleList lang={lang} items={d.related} /></section>}
      </article>
    );
  }

  if (s === "companies") {
    const c = d.company;
    const ev = (key: string) => d.evidence.filter((e: any) => e.field_key === key);
    const allEvidence = d.evidence.filter((e: any, i: number, arr: any[]) => arr.findIndex((x) => x.url === e.url) === i);
    const avatar = <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand font-display text-lg text-brand-foreground">{coInitials(cName(c) ?? "?")}</span>;
    if (coMinimal(d)) {
      const site = d.domains.find((x: any) => /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(x.normalized_domain ?? ""));
      const siteUrl = site ? `https://${site.normalized_domain}` : null;
      const norm = (u?: string) => (u ?? "").replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "").toLowerCase();
      const srcs = allEvidence.filter((e: any) => e.url);
      const T = lang === "es" ? { visit: "Visitar sitio oficial", src: "Fuente verificada", same: "Sitio oficial de la compañía", review: "La información adicional de esta compañía está en revisión editorial." }
        : lang === "pt" ? { visit: "Visitar site oficial", src: "Fonte verificada", same: "Site oficial da empresa", review: "Informações adicionais sobre esta empresa estão em revisão editorial." }
        : { visit: "Visit official website", src: "Verified source", same: "Company official website", review: "Additional company details are under editorial review." };
      return (
        <div className="max-w-3xl">
          <PageHeader compact title={cName(c)} intro={c.category} kicker={L.companies} aside={avatar} />
          {siteUrl && <a className="inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground hover:bg-burgundy" href={siteUrl} target="_blank" rel="noopener noreferrer">{T.visit} ↗</a>}
          {srcs.length > 0 && (
            <p className="mt-4 text-sm text-muted-foreground"><span className="font-semibold uppercase tracking-[0.1em] text-xs">{T.src}:</span>{" "}
              {srcs.map((e: any, i: number) => <span key={e.url}>{i > 0 && " · "}<a className="underline hover:text-burgundy" href={e.url} target="_blank" rel="noopener noreferrer">{siteUrl && norm(e.url) === norm(siteUrl) ? T.same : (e.publication_name ?? e.source_publication ?? norm(e.url))}</a></span>)}
            </p>
          )}
          <p className="mt-6 text-sm italic text-muted-foreground">{T.review}</p>
          {d.articles.length > 0 && <section className="mt-8"><SectionTitle>{L.coverage}</SectionTitle><ArticleList lang={lang} items={d.articles} /></section>}
        </div>
      );
    }
    return (
      <div>
        <PageHeader title={cName(c)} intro={c.category} kicker={L.companies} aside={avatar} />
        <div className="grid gap-12 lg:grid-cols-12"><div className="min-w-0 space-y-2 lg:col-span-8 lg:order-2">
        {d.articles.length > 0 && <section><SectionTitle>{L.coverage}</SectionTitle><ArticleList lang={lang} items={d.articles} /></section>}
        </div><aside className="lg:col-span-4 lg:order-1"><DefList rows={[
          ...(c.trade_name && c.legal_name && c.trade_name !== c.legal_name ? [[L.legal_name, c.legal_name] as [string, any]] : []),
          [L.status, L.company_status[c.status as keyof typeof L.company_status]],
          ...(d.origin ? [[L.origin, <a key="o" className="hover:text-burgundy" href={path(lang, "markets", lang !== "es" ? d.origin.slug_en : d.origin.slug_es)}>{lang !== "es" ? d.origin.name_en : d.origin.name_es}</a>] as [string, any]] : []),
          ...(c.founded_year ? [[L.founded, String(c.founded_year)] as [string, any]] : []),
          ...(d.parent ? [[L.parent, <a key="p" className="hover:text-burgundy" href={path(lang, "companies", d.parent.slug)}>{cName(d.parent)}</a>] as [string, any]] : []),
          ...d.facts.map((f: any) => [lang !== "es" ? f.label_en : f.label_es, <span key={f.field_key}>{typeof f.value === "object" ? JSON.stringify(f.value) : String(f.value)}{ev(f.field_key).length ? <sup className="ml-1 text-xs text-muted-foreground">[{ev(f.field_key).length}]</sup> : null}</span>] as [string, any]),
          ...(d.domains.length ? [[L.website, <span key="w" className="flex flex-wrap gap-3">{d.domains.map((x: any) => <a key={x.normalized_domain} rel="noopener nofollow" className="text-brand underline" href={`https://${x.normalized_domain}`}>{x.normalized_domain}</a>)}</span>] as [string, any]] : []),
        ]} /></aside></div>
        {d.markets.length > 0 && (
          <section className="mt-10"><SectionTitle>{L.operations}</SectionTitle>
            <ul className="divide-y divide-divider border-y border-divider text-sm">{d.markets.map((m: any) => <li key={m.iso_code + m.status} className="flex justify-between gap-4 py-2"><span>{lang !== "es" ? m.name_en : m.name_es}</span><span className="text-muted-foreground">{L.market_status[m.status as keyof typeof L.market_status]}{m.entry_date ? ` · ${L.entry} ${m.entry_date}` : ""}{m.exit_date ? ` · ${L.exit} ${m.exit_date}` : ""}</span></li>)}</ul></section>
        )}
        {d.people.length > 0 && (
          <section className="mt-10"><SectionTitle>{L.current_people}</SectionTitle>
            <ul className="grid gap-3 sm:grid-cols-2">{d.people.map((p: any) => <li key={p.person_slug + p.role_title}><a className="font-medium hover:text-burgundy" href={path(lang, "people", p.person_slug)}>{p.full_name}</a><span className="block text-sm text-muted-foreground">{p.role_title}{p.end_date ? ` (–${p.end_date})` : ""}</span></li>)}</ul></section>
        )}
        {d.financial && <FinancialBlock lang={lang} f={d.financial} />}
        {d.rankings.length > 0 && <section className="mt-10"><SectionTitle>{L.appearances}</SectionTitle><ul className="text-sm">{d.rankings.map((r: any) => <li key={r.edition_slug}>#{r.position} — <a className="hover:text-burgundy" href={path(lang, "data", r.edition_slug)}>{lang !== "es" ? r.edition.title_en : r.edition.title_es}</a></li>)}</ul></section>}
        {allEvidence.length > 0 && <section className="mt-10"><SectionTitle>{L.evidence}</SectionTitle><SourceList items={allEvidence} /></section>}
      </div>
    );
  }

  if (s === "people") {
    const p = d.person;
    const bio = lang !== "es" ? p.biography_en : p.biography_es;
    return (
      <div className="max-w-3xl">
        <PageHeader title={p.full_name} kicker={L.person_types[p.person_type as keyof typeof L.person_types]} aside={<Initials name={p.full_name} />} />
        {bio && <p className="prose-article">{bio}</p>}
        {d.country && <p className="mt-4 text-sm">{L.country.replace(/ \(.*\)/, "")}: <a className="hover:text-burgundy" href={path(lang, "markets", lang !== "es" ? d.country.slug_en : d.country.slug_es)}>{lang !== "es" ? d.country.name_en : d.country.name_es}</a></p>}
        {d.roles.length > 0 && (
          <section className="mt-10"><SectionTitle>{L.roles}</SectionTitle>
            <ul className="divide-y divide-divider border-y border-divider text-sm">{d.roles.map((r: any, i: number) => <li key={i} className="py-2"><span className="font-medium">{r.role_title}</span>{r.company && <> · <a className="hover:text-burgundy" href={path(lang, "companies", r.company.slug)}>{cName(r.company)}</a></>}<span className="text-muted-foreground">{r.start_date ? ` · ${r.start_date}` : ""}{r.end_date ? `–${r.end_date}` : ""}</span>{r.source_url && <> · <a rel="noopener nofollow" className="text-brand underline" href={r.source_url}>{r.source_publication}</a></>}</li>)}</ul></section>
        )}
        {d.articles.length > 0 && <section className="mt-10"><SectionTitle>{L.coverage}</SectionTitle><ArticleList lang={lang} items={d.articles} /></section>}
        {d.rankings.length > 0 && <section className="mt-10"><SectionTitle>{L.appearances}</SectionTitle><ul className="text-sm">{d.rankings.map((r: any) => <li key={r.edition_slug}>#{r.position} — <a className="hover:text-burgundy" href={path(lang, "data", r.edition_slug)}>{lang !== "es" ? r.edition.title_en : r.edition.title_es}</a></li>)}</ul></section>}
      </div>
    );
  }

  if (s === "markets") {
    const c = d.country;
    return (
      <div className="max-w-4xl">
        <PageHeader title={lang !== "es" ? c.name_en : c.name_es} kicker={L.markets} intro={c.region} aside={<span className="font-display text-6xl text-burgundy/80">{c.iso_code}</span>} />
        {d.operations.length > 0 && (
          <section className="mt-6"><SectionTitle>{L.operations}</SectionTitle>
            <ul className="divide-y divide-divider border-y border-divider text-sm">{d.operations.map((o: any, i: number) => <li key={i} className="flex justify-between gap-4 py-2">{o.company ? <a className="hover:text-burgundy" href={path(lang, "companies", o.company.slug)}>{cName(o.company)}</a> : <span />}<span className="text-muted-foreground">{L.market_status[o.status as keyof typeof L.market_status]}{o.entry_date ? ` · ${o.entry_date}` : ""}{o.source_url && <> · <a rel="noopener nofollow" className="text-brand underline" href={o.source_url}>{o.source_publication}</a></>}</span></li>)}</ul></section>
        )}
        {d.people.length > 0 && <section className="mt-10"><SectionTitle>{L.people}</SectionTitle><ul className="grid gap-2 sm:grid-cols-3">{d.people.map((p: any) => <li key={p.slug}><a className="hover:text-burgundy" href={path(lang, "people", p.slug)}>{p.full_name}</a></li>)}</ul></section>}
        {d.articles.length > 0 && <section className="mt-10"><SectionTitle>{L.coverage}</SectionTitle><ArticleList lang={lang} items={d.articles} /></section>}
      </div>
    );
  }

  if (s === "authors") {
    const a = d.author;
    const bio = lang !== "es" ? a.bio_en : a.bio_es;
    return (
      <div className="max-w-3xl">
        <PageHeader title={a.display_name} kicker={L.authors} intro={a.credentials} aside={<Initials name={a.display_name} />} />
        {bio && <p className="prose-article">{bio}</p>}
        {d.articles.length > 0 && <section className="mt-10"><SectionTitle>{L.coverage}</SectionTitle><ArticleList lang={lang} items={d.articles} /></section>}
      </div>
    );
  }

  // Ranking edition
  const e = d.edition;
  const nameOf = (x: any) => x.company_slug ? { n: cName(d.companies.find((c: any) => c.slug === x.company_slug)), h: path(lang, "companies", x.company_slug) }
    : x.person_slug ? { n: d.people.find((p: any) => p.slug === x.person_slug)?.full_name, h: path(lang, "people", x.person_slug) }
    : (() => { const c = d.countries.find((c: any) => c.iso_code === x.country_iso); return { n: c ? (lang !== "es" ? c.name_en : c.name_es) : x.country_iso, h: c ? path(lang, "markets", lang !== "es" ? c.slug_en : c.slug_es) : null }; })();
  return (
    <div className="max-w-5xl">
      <PageHeader title={lang !== "es" ? e.title_en : e.title_es} kicker={L.rankings} intro={lang !== "es" ? e.methodology_description_en : e.methodology_description_es} />
      <p className="mb-6 inline-block rounded-md bg-surface px-4 py-2 text-sm text-muted-foreground">{L.methodology}: {lang !== "es" ? e.methodology_name_en : e.methodology_name_es} v{e.methodology_version}{e.cutoff_date ? ` · ${L.cutoff}: ${e.cutoff_date}` : ""}</p>
      <div className="overflow-x-auto rounded-md border border-divider">
        <table className="data w-full border-collapse text-sm">
          <caption className="sr-only">{lang !== "es" ? e.title_en : e.title_es}</caption>
          <thead><tr className="border-b border-brand text-left"><th scope="col" className="py-2 pr-4">{L.position}</th><th scope="col" className="py-2 pr-4">{L.home === "Home" ? "Participant" : "Participante"}</th><th scope="col" className="py-2 text-right">{L.score}</th></tr></thead>
          <tbody>{d.entries.map((x: any) => { const n = nameOf(x); return (
            <tr key={x.position} className="border-b border-divider"><td className="font-display py-2 pr-4 text-lg tabular-nums text-burgundy">{x.position}</td><td className="py-2 pr-4">{n.h ? <a className="hover:text-burgundy" href={n.h}>{n.n}</a> : n.n}</td><td className="py-2 text-right tabular-nums">{Number(x.score).toFixed(2)}</td></tr>
          ); })}</tbody>
        </table>
      </div>
      {d.metrics.length > 0 && (
        <section className="mt-10"><SectionTitle>{L.breakdown}</SectionTitle>
          <div className="overflow-x-auto"><table className="data w-full border-collapse text-xs">
            <thead><tr className="border-b border-brand text-left"><th scope="col" className="py-1 pr-3">#</th><th scope="col" className="py-1 pr-3">Metric</th><th scope="col" className="py-1 pr-3 text-right">{L.value}</th><th scope="col" className="py-1 pr-3 text-right">{L.weight}</th><th scope="col" className="py-1 pr-3 text-right">{L.contribution}</th><th scope="col" className="py-1">{L.sources}</th></tr></thead>
            <tbody>{d.metrics.map((m: any, i: number) => <tr key={i} className="border-b border-divider"><td className="py-1 pr-3">{m.position}</td><td className="py-1 pr-3">{lang !== "es" ? m.label_en : m.label_es}</td><td className="py-1 pr-3 text-right tabular-nums">{m.raw_value} {m.unit}</td><td className="py-1 pr-3 text-right tabular-nums">{m.weight}</td><td className="py-1 pr-3 text-right tabular-nums">{Number(m.contribution).toFixed(2)}</td><td className="py-1">{m.source_url ? <a rel="noopener nofollow" className="text-brand underline" href={m.source_url}>{m.source_publication}</a> : m.source_publication}</td></tr>)}</tbody>
          </table></div></section>
      )}
      {d.corrections.length > 0 && <section className="mt-10 border-l-2 border-brand pl-4"><h2 className="font-display text-xl text-brand">{L.corrections}</h2><ul className="mt-2 space-y-1 text-sm">{d.corrections.filter((c: any) => c.public_note).map((c: any, i: number) => <li key={i}>{fmtDate(c.created_at, lang)} — {c.public_note}</li>)}</ul></section>}
    </div>
  );
}

/** Wikimedia Commons attribution: caption holds "wm|authorUrl|fileUrl|licenseUrl|adapted"; credit holds "Author / Wikimedia Commons — License". */
function CommonsCredit({ caption, credit, lang }: { caption: string; credit: string; lang: string }) {
  const [kind, authorUrl, fileUrl, licenseUrl, adapted, repo, loc] = caption.split("|");
  const ov = kind === "ov";
  const m = ov ? credit.match(/^(.*) \/ .*, via Openverse — (.*)$/) : credit.match(/^(.*) \/ Wikimedia Commons — (.*)$/);
  const author = m?.[1] ?? credit, license = m?.[2] ?? "";
  const lead = loc ? ({ en: `Illustrative image of ${loc}. Photo: `, es: `Imagen ilustrativa de ${loc}. Foto: `, pt: `Imagem ilustrativa de ${loc}. Foto: ` } as Record<string, string>)[lang] : undefined;
  const T0 = ({ en: ["Illustrative image. Photo: ", " Adapted for editorial format."], es: ["Imagen ilustrativa. Foto: ", " Adaptada para formato editorial."], pt: ["Imagem ilustrativa. Foto: ", " Adaptada para formato editorial."] } as Record<string, [string, string]>)[lang] ?? ["Illustrative image. Photo: ", " Adapted for editorial format."];
  const T: [string, string] = [lead ?? T0[0], T0[1]];
  const A = ({ href, children }: { href: string | undefined; children: ReactNode }) => <a className="underline" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
  return (
    <figcaption className="mt-2 text-sm text-muted-foreground">
      {T[0]}<A href={authorUrl || fileUrl}>{author}</A> / {ov ? <><A href={fileUrl}>{repo}</A>, via <A href="https://openverse.org">Openverse</A></> : <A href={fileUrl}>Wikimedia Commons</A>} — {licenseUrl ? <A href={licenseUrl}>{license}</A> : license}{adapted === "1" && T[1]}
    </figcaption>
  );
}
