import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET: async () => {
        const { siteOrigin } = await import("@/lib/public/db.server");
        const origin = await siteOrigin();
        const body = `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /en/search\nDisallow: /es/buscar\n\nSitemap: ${origin}/sitemap.xml\nSitemap: ${origin}/news-sitemap.xml\n`;
        return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
      },
    },
  },
});
