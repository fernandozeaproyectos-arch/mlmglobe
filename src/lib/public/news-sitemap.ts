import { path, type Lang } from "./i18n";

export type NewsSitemapArticle = {
  article_language: Lang;
  slug: string;
  title: string;
  published_at: string;
};

/** Google News only accepts articles from the last two days, and at most 1,000 per file. */
export const NEWS_WINDOW_MS = 48 * 3600_000;
export const NEWS_LIMIT = 1000;

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};
const esc = (s: string) =>
  s
    // Control characters are illegal in XML 1.0 and would invalidate the whole file.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/[&<>"']/g, (c) => ENTITIES[c]!);

export function renderNewsSitemap(
  articles: NewsSitemapArticle[],
  origin: string,
  now = Date.now(),
) {
  const urls = articles
    .filter((a) => {
      const at = Date.parse(a.published_at);
      return at >= now - NEWS_WINDOW_MS && at <= now;
    })
    .slice(0, NEWS_LIMIT)
    .map(
      (a) =>
        `<url><loc>${esc(origin + path(a.article_language, "news", a.slug))}</loc><news:news><news:publication><news:name>MLM Globe</news:name><news:language>${a.article_language}</news:language></news:publication><news:publication_date>${new Date(a.published_at).toISOString()}</news:publication_date><news:title>${esc(a.title)}</news:title></news:news></url>\n`,
    );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n${urls.join("")}</urlset>\n`;
}
