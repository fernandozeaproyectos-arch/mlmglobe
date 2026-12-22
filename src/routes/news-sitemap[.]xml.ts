import { createFileRoute } from "@tanstack/react-router";
import {
  NEWS_LIMIT,
  NEWS_WINDOW_MS,
  renderNewsSitemap,
  type NewsSitemapArticle,
} from "@/lib/public/news-sitemap";

/** Google News sitemap: editorial articles from the last 48 hours in every edition. */
export const Route = createFileRoute("/news-sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const { publicDb, siteOrigin } = await import("@/lib/public/db.server");
        const now = Date.now();
        const { data, error } = await publicDb()
          .from("public_editorial_articles")
          .select("article_language,slug,title,published_at")
          .gte("published_at", new Date(now - NEWS_WINDOW_MS).toISOString())
          .lte("published_at", new Date(now).toISOString())
          .order("published_at", { ascending: false })
          .limit(NEWS_LIMIT);
        // An outage must not look like "no recent news" to crawlers.
        if (error)
          return new Response("Unavailable", {
            status: 503,
            headers: { "cache-control": "no-store" },
          });
        const xml = renderNewsSitemap(
          (data ?? []) as NewsSitemapArticle[],
          await siteOrigin(),
          now,
        );
        return new Response(xml, {
          headers: {
            "content-type": "application/xml; charset=utf-8",
            "cache-control": "public, max-age=300",
          },
        });
      },
    },
  },
});
