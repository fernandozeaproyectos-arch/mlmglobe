import type { Lang } from "./i18n";

export type SeoInput = {
  origin: string;
  lang: Lang;
  title: string;
  description: string;
  path: string; // self path, e.g. /en/news
  alternates?: { en?: string; es?: string } | null; // only public counterparts
  noindex?: boolean;
  ogType?: "website" | "article" | "profile";
  image?: string | null;
  largePreview?: boolean;
  jsonLd?: object[];
};

export function seo(i: SeoInput) {
  const url = `${i.origin}${i.path}`;
  const meta: Record<string, string>[] = [
    { title: i.title },
    { name: "description", content: i.description },
    { property: "og:title", content: i.title },
    { property: "og:description", content: i.description },
    { property: "og:url", content: url },
    { property: "og:type", content: i.ogType ?? "website" },
    { property: "og:locale", content: i.lang === "es" ? "es_ES" : "en_US" },
    { name: "twitter:card", content: i.image ? "summary_large_image" : "summary" },
    { name: "twitter:title", content: i.title },
    { name: "twitter:description", content: i.description },
    { name: "robots", content: i.noindex ? "noindex, follow" : i.largePreview ? "index, follow, max-image-preview:large" : "index, follow" },
  ];
  if (i.image) {
    meta.push({ property: "og:image", content: i.image }, { name: "twitter:image", content: i.image });
  }
  const links: Record<string, string>[] = [];
  if (!i.noindex) links.push({ rel: "canonical", href: url });
  const alt = i.alternates;
  if (!i.noindex && alt?.en && alt?.es) {
    links.push(
      { rel: "alternate", hrefLang: "en", href: `${i.origin}${alt.en}` },
      { rel: "alternate", hrefLang: "es", href: `${i.origin}${alt.es}` },
      { rel: "alternate", hrefLang: "x-default", href: `${i.origin}${alt.en}` },
    );
  }
  const scripts = (i.jsonLd ?? []).map((o) => ({ type: "application/ld+json", children: JSON.stringify(o).replace(/</g, "\\u003c") }));
  return { meta, links, scripts };
}

export function breadcrumb(origin: string, items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: items.map((x, n) => ({ "@type": "ListItem", position: n + 1, name: x.name, item: `${origin}${x.path}` })),
  };
}

export function publisher(origin: string, name: string) {
  return { "@type": "Organization", name, url: `${origin}/en/` };
}

export const stripHtml = (s: string | null | undefined) => (s ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
export const clip = (s: string, n = 155) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
