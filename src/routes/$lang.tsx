import { createFileRoute, notFound, Outlet, redirect, useMatches } from "@tanstack/react-router";
import logoColor from "@/assets/mlm-logo-color.png.asset.json";
import { PageLoading } from "@/components/site/Parts";
import { SiteShell } from "@/components/site/Shell";
import { getShell } from "@/lib/public/public.functions";
import { isLang, t, type Lang } from "@/lib/public/i18n";
import { legacySectionPath } from "@/lib/imports/flask-links";
import { resolveArchiveArticle } from "@/lib/imports/flask-links.functions";

export const Route = createFileRoute("/$lang")({
  loader: async ({ params, location }) => {
    if (!isLang(params.lang)) {
      const section = legacySectionPath(location.pathname, location.searchStr);
      if (section) throw redirect({ href: section, statusCode: 301 });
      const news = location.pathname.match(/^\/news\/([a-z0-9-]+)-(\d+)$/);
      const numeric = location.pathname.match(/^\/noticia\/(\d+)$/);
      const id = Number(news?.[2] ?? numeric?.[1]);
      if (Number.isSafeInteger(id) && id > 0) {
        const target = await resolveArchiveArticle({ data: { id, originalSlug: news ? `${news[1]}-${news[2]}` : undefined } });
        if (target) throw redirect({ href: target, statusCode: 301 });
      }
      throw notFound();
    }
    return getShell({ data: { lang: params.lang } });
  },
  staleTime: 60_000,
  head: ({ loaderData, params }) => {
    const lang = (isLang(params.lang) ? params.lang : "en") as Lang;
    if (!loaderData) return { meta: [{ title: "MLM Globe" }] };
    const name = loaderData.settings.wordmark_text === "MLM GLOBE" ? "MLM Globe" : loaderData.settings.wordmark_text;
    return {
      meta: [{ property: "og:site_name", content: name }],
      links: loaderData.settings.favicon_url ? [{ rel: "icon", href: loaderData.settings.favicon_url }] : [],
      scripts: [{
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "NewsMediaOrganization", "@id": `${loaderData.origin}/#org`, name, url: `${loaderData.origin}/en`, description: t(lang).publication,
              ...(loaderData.settings.logo_url ? { logo: loaderData.settings.logo_url } : {}) },
            { "@type": "WebSite", "@id": `${loaderData.origin}/#website`, name, url: `${loaderData.origin}/${lang}`, inLanguage: lang, publisher: { "@id": `${loaderData.origin}/#org` } },
          ],
        }),
      }],
    };
  },
  component: LangLayout,
  notFoundComponent: SiteNotFound,
  pendingComponent: PageLoading,
});

function LangLayout() {
  const shell = Route.useLoaderData();
  const { lang } = Route.useParams() as { lang: Lang };
  const matches = useMatches();
  let alternate: Partial<Record<Lang, string>> | null = null;
  for (const m of matches) {
    const ld = m.loaderData as { alternate?: Partial<Record<Lang, string>> | null } | undefined;
    if (ld && "alternate" in ld) alternate = ld.alternate ?? null;
  }
  return (
    <SiteShell lang={lang} shell={shell} alternate={alternate}>
      <Outlet />
    </SiteShell>
  );
}

export function SiteNotFound() {
  const params = Route.useParams() as { lang?: string };
  const lang: Lang = params.lang && isLang(params.lang) ? params.lang : "en";
  const L = t(lang);
  return (
    <div className="site min-h-screen px-4 py-20" lang={lang}>
      <div className="mx-auto max-w-xl text-center">
        <img src={logoColor.url} alt="MLM Globe" className="mx-auto h-12 w-auto" width={144} height={48} />
        <h1 className="font-display mt-6 text-3xl text-brand">{L.not_found}</h1>
        <p className="mt-3 text-muted-foreground">{L.not_found_text}</p>
        <a href={`/${lang}`} className="btn-brand mt-6">{L.go_home}</a>
      </div>
    </div>
  );
}
