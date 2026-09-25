import { createFileRoute, notFound, Outlet, useMatches } from "@tanstack/react-router";
import { SiteShell } from "@/components/site/Shell";
import { getShell } from "@/lib/public/public.functions";
import { isLang, t, type Lang } from "@/lib/public/i18n";

export const Route = createFileRoute("/$lang")({
  loader: async ({ params }) => {
    if (!isLang(params.lang)) throw notFound();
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
});

function LangLayout() {
  const shell = Route.useLoaderData();
  const { lang } = Route.useParams() as { lang: Lang };
  const matches = useMatches();
  let alternate: string | null = null;
  for (const m of matches) {
    const ld = m.loaderData as { alternate?: string | null } | undefined;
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
        <p className="wordmark text-lg text-brand">MLM GLOBE</p>
        <h1 className="font-display mt-6 text-3xl text-brand">{L.not_found}</h1>
        <p className="mt-3 text-muted-foreground">{L.not_found_text}</p>
        <a href={`/${lang}`} className="mt-6 inline-block bg-ink px-4 py-2 text-sm text-brand-foreground hover:bg-accent">{L.go_home}</a>
      </div>
    </div>
  );
}
