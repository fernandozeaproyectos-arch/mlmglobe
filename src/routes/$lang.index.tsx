import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { getHome } from "@/lib/public/public.functions";
import { othersFor, path, t, type Lang } from "@/lib/public/i18n";
import { seo } from "@/lib/public/seo";
import { ArticleItem, Chip, EmptyState, Initials, PartnerLabel, SectionTitle } from "@/components/site/Parts";
import isotype from "@/assets/mlm-isotype.png.asset.json";
import { fmtMoney } from "@/lib/rankings/text";
import { NewsletterForm } from "@/components/site/Forms";
import { ErrorBody, NotFoundBody } from "@/components/site/NotFound";

const parent = getRouteApi("/$lang");

export const Route = createFileRoute("/$lang/")({
  loader: async ({ params, parentMatchPromise }) => {
    const lang = params.lang as Lang;
    const [home, shell] = await Promise.all([getHome({ data: { lang } }), parentMatchPromise.then((m) => m.loaderData!)]);
    return { ...home, origin: shell.origin, alternate: othersFor(lang, (l) => path(l)) };
  },
  head: ({ loaderData, params }) => {
    const lang = params.lang as Lang;
    const L = t(lang);
    if (!loaderData) return {};
    return seo({
      origin: loaderData.origin, lang, path: `/${lang}`,
      title: `MLM Globe — ${L.descriptor}`,
      description: L.publication, alternates: loaderData.alternate,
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
  const latestList = d.articles.slice(0, 8); // newest published first, same language
  return (
    <div className="space-y-16">
      <h1 className="sr-only">{`MLM Globe — ${L.descriptor}`}</h1>
      {lead ? (
        <section aria-label={lang !== "es" ? "Lead stories" : "Historias principales"} className="grid gap-10 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-8"><ArticleItem lang={lang} a={lead} size="lg" withImage priority /></div>
          <div className="min-w-0 lg:col-span-4 lg:border-l lg:border-divider lg:pl-8">
            <p className="eyebrow mb-4">{L.latest}</p>
            {secondary.length > 0 ? (
              <div className="divide-y divide-divider">{secondary.map((a) => <div key={a.slug} className="py-5 first:pt-0"><ArticleItem lang={lang} a={a} size="sm" withImage /></div>)}</div>
            ) : <p className="text-sm text-muted-foreground">{L.empty_text}</p>}
          </div>
        </section>
      ) : (
        <section className="relative overflow-hidden rounded-md bg-brand px-6 py-14 text-brand-foreground sm:px-12 sm:py-20">
          <img src={isotype.url} alt="" aria-hidden="true" className="pointer-events-none absolute -right-20 -top-20 h-[26rem] w-[26rem] opacity-10 brightness-0 invert" />
          <span aria-hidden="true" className="absolute left-0 top-0 h-1.5 w-28 bg-burgundy" />
          <div className="relative max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] opacity-80">{lang === "en" ? s0.descriptor_en : lang === "es" ? s0.descriptor_es : L.descriptor}</p>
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
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">{tertiary.map((a) => <div key={a.slug} className="h-full border-t-2 border-burgundy pt-4"><ArticleItem lang={lang} a={a} size="sm" withImage /></div>)}</div>
        </section>
      )}

      {([
        ["Industry Moves", "Movimientos de la industria", "Movimentos da indústria", d.moves],
        [L.formats_map.analysis, L.formats_map.analysis, L.formats_map.analysis, d.analysis],
        ["Resources", "Recursos", "Recursos", d.resources],
      ] as const).map(([en, es, pt, items]) => items.length > 0 && (
        <section key={en}>
          <SectionTitle {...(en === "Analysis" || en === "Resources" ? { href: path(lang, en.toLowerCase() as "analysis" | "resources"), more: `${lang === "es" ? es : lang === "pt" ? pt : en} →` } : {})}>{lang === "es" ? es : lang === "pt" ? pt : en}</SectionTitle>
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">{items.map((a) => <div key={a.slug} className="h-full border-t-2 border-burgundy pt-4"><ArticleItem lang={lang} a={a} size="sm" withImage /></div>)}</div>
        </section>
      ))}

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
                {d.markets.map((m) => <li key={m.iso_code}><Chip href={path(lang, "markets", lang !== "es" ? m.slug_en : m.slug_es)}>{lang !== "es" ? m.name_en : m.name_es}</Chip></li>)}
              </ul>
            </section>
          )}
        </div>
      )}

      <section>
        <SectionTitle href={path(lang, "rankings")} more={`${L.rankings} →`}>{L.rankings_data}</SectionTitle>
        {d.revenueTop.length > 0 ? (
          <div className="rounded-md border border-divider bg-card p-6 sm:p-8">
            <p className="eyebrow">{L.rankings}</p>
            <p className="font-display mt-2 text-2xl text-brand sm:text-3xl">{lang === "es" ? `Ranking de ingresos públicamente reportados — FY${d.revenueFy}` : lang === "pt" ? `Ranking de receitas publicamente reportadas — FY${d.revenueFy}` : `Publicly Reported Revenue Ranking — FY${d.revenueFy}`}</p>
            <ol className="mt-5 divide-y divide-divider">
              {d.revenueTop.map((r) => (
                <li key={r.rank} className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 py-3">
                  <span className="font-display text-2xl text-burgundy">{r.rank}</span>
                  <span className="truncate font-semibold">{r.company_slug ? <a className="hover:text-burgundy" href={path(lang, "companies", r.company_slug)}>{r.name}</a> : r.name}</span>
                  <span className="text-right text-sm tabular-nums">{fmtMoney(r.revenue_usd, "USD", lang)}</span>
                </li>
              ))}
            </ol>
            <a className="btn-brand mt-5" href={`${path(lang, "rankings")}/global-revenue`}>{lang === "es" ? "Ver ranking completo" : lang === "pt" ? "Ver ranking completo" : "View full ranking"} →</a>
          </div>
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
