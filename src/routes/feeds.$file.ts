import { createFileRoute } from "@tanstack/react-router";
import { path, t, type Lang } from "@/lib/public/i18n";

/* eslint-disable @typescript-eslint/no-explicit-any */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** RSS 2.0 feed of published editorial articles per edition: /feeds/en.xml, /feeds/es.xml, /feeds/pt.xml */
export const Route = createFileRoute("/feeds/$file")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const m = /^(en|es|pt)\.xml$/.exec(params.file);
        if (!m) return new Response("Not found", { status: 404 });
        const lang = m[1] as Lang;
        const { publicDb, siteOrigin } = await import("@/lib/public/db.server");
        const origin = await siteOrigin();
        const { data } = await publicDb().from("public_editorial_articles")
          .select("slug,title,dek,published_at,author_name").eq("article_language", lang)
          .order("published_at", { ascending: false }).limit(50);
        const items = ((data ?? []) as any[]).map((a) => {
          const link = `${origin}${path(lang, "news", a.slug)}`;
          return `<item><title>${esc(a.title)}</title><link>${esc(link)}</link><guid isPermaLink="true">${esc(link)}</guid><pubDate>${new Date(a.published_at).toUTCString()}</pubDate>${a.dek ? `<description>${esc(a.dek)}</description>` : ""}${a.author_name ? `<dc:creator>${esc(a.author_name)}</dc:creator>` : ""}</item>`;
        }).join("\n");
        const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>MLM Globe (${lang.toUpperCase()})</title><link>${origin}/${lang}</link><description>${esc(t(lang).publication)}</description><language>${lang}</language>\n${items}\n</channel></rss>\n`;
        return new Response(xml, { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=900" } });
      },
    },
  },
});
