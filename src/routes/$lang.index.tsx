import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { getHome } from "@/lib/public/public.functions";
import { path, t, type Lang } from "@/lib/public/i18n";
import { seo } from "@/lib/public/seo";
import { ArticleItem, PartnerLabel, SectionTitle } from "@/components/site/Parts";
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
  const supporting = rest.slice(0, 4);
  const latest = rest.slice(4, 12);
  return (
    <div className="space-y-14">
      <h1 className="sr-only">{lang === "en" ? "MLM Globe — Direct Selling News & Intelligence" : "MLM Globe — Noticias e inteligencia de venta directa"}</h1>
      {lead ? (
        <section aria-label={lang === "en" ? "Lead stories" : "Historias principales"} className="grid gap-8 md:grid-cols-3">
          <div className="md:col-span-2 md:border-r md:border-divider md:pr-8"><ArticleItem lang={lang} a={lead} size="lg" /></div>
          {supporting.length > 0 && (
            <div className="space-y-6 divide-y divide-divider">
              {supporting.map((a) => <div key={a.slug} className="pt-6 first:pt-0"><ArticleItem lang={lang} a={a} size="sm" /></div>)}
            </div>
          )}
        </section>
      ) : (
        <section className="border-y border-divider py-12">
          <p className="font-display text-2xl text-brand">{L.publication}</p>
        </section>
      )}

      {latest.length > 0 && (
        <section>
          <SectionTitle href={path(lang, "news")} more={`${L.news} →`}>{L.latest}</SectionTitle>
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">{latest.map((a) => <ArticleItem key={a.slug} lang={lang} a={a} size="sm" />)}</div>
        </section>
      )}

      {d.companies.length > 0 && (
        <section>
          <SectionTitle href={path(lang, "companies")} more={`${L.companies} →`}>{L.focus}</SectionTitle>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {d.companies.map((c) => (
              <li key={c.slug} className="border-t border-divider pt-3">
                <a href={path(lang, "companies", c.slug)} className="font-display text-lg text-brand hover:text-burgundy">{c.trade_name ?? c.legal_name}</a>
                {c.category && <p className="text-sm text-muted-foreground">{c.category}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.people.length > 0 && (
        <section>
          <SectionTitle href={path(lang, "people")} more={`${L.people} →`}>{L.people_field}</SectionTitle>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {d.people.map((p) => (
              <li key={p.slug} className="border-t border-divider pt-3">
                <a href={path(lang, "people", p.slug)} className="font-display text-lg text-brand hover:text-burgundy">{p.full_name}</a>
                <p className="text-sm text-muted-foreground">{L.person_types[p.person_type as keyof typeof L.person_types]}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.markets.length > 0 && (
        <section>
          <SectionTitle href={path(lang, "markets")} more={`${L.markets} →`}>{L.markets}</SectionTitle>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {d.markets.map((m) => <li key={m.iso_code}><a className="text-sm hover:text-burgundy" href={path(lang, "markets", lang === "en" ? m.slug_en : m.slug_es)}>{lang === "en" ? m.name_en : m.name_es}</a></li>)}
          </ul>
        </section>
      )}

      <section>
        <SectionTitle href={path(lang, "rankings")} more={`${L.rankings} →`}>{L.rankings_data}</SectionTitle>
        {d.rankings.length > 0 ? (
          <ul className="grid gap-4 sm:grid-cols-3">
            {d.rankings.map((r) => <li key={r.slug}><a className="font-display text-lg text-brand hover:text-burgundy" href={path(lang, "data", r.slug)}>{lang === "en" ? r.title_en : r.title_es}</a></li>)}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground"><span className="mr-2 uppercase tracking-[0.12em] text-brand">{L.coming_soon}</span>{L.rankings_soon_text}</p>
        )}
      </section>

      {(d.partner.length > 0 || d.placements.length > 0) && (
        <section aria-label={L.partner_content} className="border border-divider bg-card p-6">
          <PartnerLabel lang={lang} />
          <ul className="mt-4 grid gap-4 sm:grid-cols-3">
            {(d.placements.length ? d.placements.map((p) => ({ slug: p.article_slug, title: p.title, sponsor: p.sponsor_name })) : d.partner.map((p) => ({ slug: p.slug, title: p.title, sponsor: null as string | null }))).map((p) => (
              <li key={p.slug}>
                {p.sponsor && <p className="text-xs text-muted-foreground">{L.sponsored} · {p.sponsor}</p>}
                <a href={path(lang, "partner", p.slug)} className="text-base text-foreground hover:text-burgundy">{p.title}</a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="border-t border-brand pt-6">
        <h2 className="font-display text-2xl text-brand">{L.newsletter_title}</h2>
        <p className="mb-4 mt-1 text-sm text-muted-foreground">{L.newsletter_text}</p>
        <NewsletterForm lang={lang} enabled={shell.settings.forms_enabled} compact />
      </section>
    </div>
  );
}
