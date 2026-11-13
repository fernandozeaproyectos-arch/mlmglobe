import { useState } from "react";
import { Button } from "@/components/ui/button";
import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { getHome } from "@/lib/public/public.functions";
import { othersFor, path, t, type Lang } from "@/lib/public/i18n";
import { seo } from "@/lib/public/seo";
import { ArticleItem, EmptyState } from "@/components/site/Parts";
import { ErrorBody, NotFoundBody } from "@/components/site/NotFound";

const parent = getRouteApi("/$lang");

export const Route = createFileRoute("/$lang/")({
  loader: async ({ params, parentMatchPromise }) => {
    const lang = params.lang as Lang;
    const [home, shell] = await Promise.all([getHome({ data: { lang } }), parentMatchPromise.then((m) => { if (!m.loaderData) throw new Error("Edition unavailable"); return m.loaderData; })]);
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
  const L = t(lang);
  const [source, setSource] = useState<string | null>(null);
  const [lead, ...rest] = d.articles;
  const sources = [...new Set(d.articles.map(a => a.primary_source_publication as string).filter(Boolean))];
  const items = source ? rest.filter(a => a.primary_source_publication === source) : rest;
  return <>
    <h1 className="sr-only">MLM Globe — {L.descriptor}</h1>
    {lead && <ArticleItem lang={lang} a={lead} size="lg" withImage priority />}
    <div className="portal-chips" aria-label={L.sources}>
      <Button variant={source === null ? "default" : "outline"} onClick={() => setSource(null)}>{L.all}</Button>
      {sources.map(name => <Button key={name} variant={source === name ? "default" : "outline"} onClick={() => setSource(name)}>{name}</Button>)}
    </div>
    <div className="portal-section-heading"><h2>{L.latest}</h2><span>{d.articles.length}</span></div>
    <div className="portal-feed">{items.map(a => <ArticleItem key={a.slug} lang={lang} a={a} withImage />)}</div>
    {!items.length && <EmptyState title={L.nothing_yet} />}
    <div className="portal-more"><Button asChild><a href={path(lang, "news")}>{L.news} →</a></Button></div>
  </>;
}
