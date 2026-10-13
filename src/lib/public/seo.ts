import { LANGS, type Lang } from "./i18n";

export type Alternates = Partial<Record<Lang, string>>;

export type SeoInput = {
  origin: string;
  lang: Lang;
  title: string;
  description: string;
  path: string; // self path, e.g. /en/news
  alternates?: Alternates | null; // other-language public counterparts (self is added automatically)
  noindex?: boolean;
  keepCanonical?: boolean;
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
    { property: "og:locale", content: i.lang === "es" ? "es_ES" : i.lang === "pt" ? "pt_BR" : "en_US" },
    { name: "twitter:card", content: i.image ? "summary_large_image" : "summary" },
    { name: "twitter:title", content: i.title },
    { name: "twitter:description", content: i.description },
    { name: "robots", content: i.noindex ? "noindex, follow" : i.largePreview ? "index, follow, max-image-preview:large" : "index, follow" },
  ];
  if (i.image) {
    meta.push({ property: "og:image", content: i.image }, { name: "twitter:image", content: i.image });
  }
  const links: Record<string, string>[] = [];
  if (!i.noindex || i.keepCanonical) links.push({ rel: "canonical", href: url });
  const alt: Alternates = { ...(i.alternates ?? {}), [i.lang]: i.path };
  const present = LANGS.filter((l) => alt[l]);
  if (!i.noindex && i.alternates && present.length > 1) {
    for (const l of present) links.push({ rel: "alternate", hrefLang: l, href: `${i.origin}${alt[l]}` });
    links.push({ rel: "alternate", hrefLang: "x-default", href: `${i.origin}${alt.en ?? alt[present[0]!]}` });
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
  return { "@type": "Organization", name, url: `${origin}/en` };
}

export const stripHtml = (s: string | null | undefined) => (s ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
export const clip = (s: string, n = 155) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** Versioned cover URL: the version changes only when the cover file (image_path) changes, so caches refresh exactly then. */
export function coverUrl(lang: string, slug: string, imagePath: string, origin = "") {
  let h = 5381; for (const c of imagePath) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return `${origin}/api/public/cover/${lang}/${slug}?v=${h.toString(36)}`;
}
