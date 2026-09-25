import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { getHome } from "@/lib/public/public.functions";
import { path, t, type Lang } from "@/lib/public/i18n";
import { seo } from "@/lib/public/seo";
import { ArticleItem, Chip, EmptyState, Initials, PartnerLabel, SectionTitle } from "@/components/site/Parts";
import isotype from "@/assets/mlm-isotype.png.asset.json";
import { NewsletterForm } from "@/components/site/Forms";
import { ErrorBody, NotFoundBody } from "@/components/site/NotFound";

const parent = getRouteApi("/$lang");

export const Route = createFileRoute("/$lang/")({
  loader: async ({ params, parentMatchPromise }) => {
    const lang = params.lang as Lang;
    const [home, shell] = await Promise.all([getHome({ data: { lang } }), parentMatchPromise.then((m) => m.loaderData!)]);
    return { ...home, origin: shell.origin, alternate: path(lang === "en" ? "es" : "en") };
  },
  head: ({ loaderData, params }) => {
    const lang = params.lang as Lang;
    const L = t(lang);
    if (!loaderData) return {};
    return seo({
      origin: loaderData.origin, lang, path: `/${lang}`,
      title: lang === "en" ? "MLM Globe — Direct Selling News & Intelligence" : "MLM Globe — Noticias e inteligencia de venta directa",
      description: L.publication, alternates: { en: "/en", es: "/es" },
    });
  },
  component: Home,
  notFoundComponent: NotFoundBody,
  errorComponent: ErrorBody,
});

function Home() {
  const d = Route.useLoaderData();
  const { lang } = Route.useParams() as { lang: Lang };
  const shell = parent.useLoaderData();
  const L = t(lang);
  const [lead, ...rest] = d.articles;
  const s0 = shell.settings;
  const secondary = rest.slice(0, 2);
  const tertiary = rest.slice(2, 6);
  const latestList = rest.slice(6, 14);
  return (
    <div className="space-y-16">
      <h1 className="sr-only">{lang === "en" ? "MLM Globe — Direct Selling News & Intelligence" : "MLM Globe — Noticias e inteligencia de venta directa"}</h1>
      {lead ? (
        <section aria-label={lang === "en" ? "Lead stories" : "Historias principales"} className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-8"><ArticleItem lang={lang} a={lead} size="lg" /></div>
          <div className="lg:col-span-4 lg:border-l lg:border-divider lg:pl-8">
            <p className="eyebrow mb-4">{L.latest}</p>
            {secondary.length > 0 ? (
              <div className="divide-y divide-divider">{secondary.map((a) => <div key={a.slug} className="py-5 first:pt-0"><ArticleItem lang={lang} a={a} size="md" /></div>)}</div>
            ) : <p className="text-sm text-muted-foreground">{L.empty_text}</p>}
          </div>
        </section>
      ) : (
        <section className="relative overflow-hidden rounded-md bg-brand px-6 py-14 text-brand-foreground sm:px-12 sm:py-20">
          <img src={isotype.url} alt="" aria-hidden="true" className="pointer-events-none absolute -right-20 -top-20 h-[26rem] w-[26rem] opacity-10 brightness-0 invert" />
          <span aria-hidden="true" className="absolute left-0 top-0 h-1.5 w-28 bg-burgundy" />
          <div className="relative max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] opacity-80">{lang === "en" ? s0.descriptor_en : s0.descriptor_es}</p>
            <p className="font-display mt-4 text-3xl leading-tight sm:text-5xl">{L.home_empty_title}</p>
            <p className="mt-5 max-w-2xl text-lg opacity-90">{L.home_empty_text}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a className="btn-light" href={path(lang, "companies")}>{L.companies}</a>
              <a className="btn-light" href={path(lang, "markets")}>{L.markets}</a>
              <a className="rounded-md border border-brand-foreground/60 px-4 py-2 text-sm font-semibold hover:bg-brand-foreground/10" href={path(lang, "about")}>{L.how_we_work}</a>
            </div>
          </div>
        </section>
      )}

      {tertiary.length > 0 && (
        <section>
          <SectionTitle href={path(lang, "news")} more={`${L.news} →`}>{L.news}</SectionTitle>
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">{tertiary.map((a) => <div key={a.slug} className="border-t-2 border-burgundy pt-4"><ArticleItem lang={lang} a={a} size="sm" /></div>)}</div>
        </section>
      )}

      {latestList.length > 0 && (
        <section className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <SectionTitle>{L.latest}</SectionTitle>
            <ol className="divide-y divide-divider">{latestList.map((a, i) => (
              <li key={a.slug} className="flex gap-5 py-4"><span className="font-display w-8 shrink-0 text-2xl text-burgundy">{String(i + 1).padStart(2, "0")}</span><div className="min-w-0"><ArticleItem lang={lang} a={a} size="sm" /></div></li>
            ))}</ol>
          </div>
        </section>
      )}

      {d.companies.length > 0 && (
        <section>
          <SectionTitle href={path(lang, "companies")} more={`${L.companies} →`}>{L.focus}</SectionTitle>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {d.companies.map((c) => (
              <li key={c.slug}>
                <a href={path(lang, "companies", c.slug)} className="card-link h-full">
                  <span className="font-display block text-xl text-brand">{c.trade_name ?? c.legal_name}</span>
                  {c.category && <span className="mt-1 block text-sm text-muted-foreground">{c.category}</span>}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(d.people.length > 0 || d.markets.length > 0) && (
        <div className="grid gap-12 lg:grid-cols-2">
          {d.people.length > 0 && (
            <section>
              <SectionTitle href={path(lang, "people")} more={`${L.people} →`}>{L.people_field}</SectionTitle>
              <ul className="divide-y divide-divider">
                {d.people.map((p) => (
                  <li key={p.slug} className="flex items-center gap-4 py-3">
                    <Initials name={p.full_name} />
                    <div className="min-w-0"><a href={path(lang, "people", p.slug)} className="font-display text-lg text-brand hover:text-burgundy">{p.full_name}</a>
                    <p className="text-sm text-muted-foreground">{L.person_types[p.person_type as keyof typeof L.person_types]}</p></div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {d.markets.length > 0 && (
            <section>
              <SectionTitle href={path(lang, "markets")} more={`${L.markets} →`}>{L.markets}</SectionTitle>
              <ul className="flex flex-wrap gap-2">
                {d.markets.map((m) => <li key={m.iso_code}><Chip href={path(lang, "markets", lang === "en" ? m.slug_en : m.slug_es)}>{lang === "en" ? m.name_en : m.name_es}</Chip></li>)}
              </ul>
            </section>
          )}
        </div>
      )}

      <section>
        <SectionTitle href={path(lang, "rankings")} more={`${L.rankings} →`}>{L.rankings_data}</SectionTitle>
        {d.rankings.length > 0 ? (
          <ul className="grid gap-4 sm:grid-cols-3">
            {d.rankings.map((r) => <li key={r.slug}><a className="card-link h-full" href={path(lang, "data", r.slug)}><span className="eyebrow">{L.rankings}</span><span className="font-display mt-2 block text-xl text-brand">{lang === "en" ? r.title_en : r.title_es}</span></a></li>)}
          </ul>
        ) : (
          <EmptyState eyebrow={L.coming_soon} title={L.rankings_soon_text} />
        )}
      </section>

      {(d.partner.length > 0 || d.placements.length > 0) && (
        <section aria-label={L.partner_content} className="rounded-md border border-divider bg-partner/40 p-6">
          <PartnerLabel lang={lang} />
          <ul className="mt-4 grid gap-4 sm:grid-cols-3">
            {(d.placements.length ? d.placements.map((p) => ({ slug: p.article_slug, title: p.title, sponsor: p.sponsor_name })) : d.partner.map((p) => ({ slug: p.slug, title: p.title, sponsor: null as string | null }))).map((p) => (
              <li key={p.slug}>
                {p.sponsor && <p className="text-xs text-muted-foreground">{L.sponsored} · {p.sponsor}</p>}
                <a href={path(lang, "partner", p.slug)} className="font-display text-lg text-brand hover:text-burgundy">{p.title}</a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid gap-8 overflow-hidden rounded-md border border-divider lg:grid-cols-2">
        <div className="bg-surface p-8 sm:p-10">
          <p className="eyebrow">{L.partner}</p>
          <h2 className="font-display mt-3 text-3xl text-brand">{L.partner_cta_title}</h2>
          <p className="mt-3 text-muted-foreground">{L.partner_cta_text}</p>
          <a href={path(lang, "partner")} className="btn-brand mt-6">{L.partner_cta_btn} →</a>
        </div>
        <div className="p-8 sm:p-10">
          <p className="eyebrow">{L.newsletter}</p>
          <h2 className="font-display mt-3 text-3xl text-brand">{L.newsletter_title}</h2>
          <p className="mb-4 mt-3 text-muted-foreground">{L.newsletter_text}</p>
          <NewsletterForm lang={lang} enabled={shell.settings.forms_enabled} compact />
        </div>
      </section>
    </div>
  );
}
