import { createFileRoute } from "@tanstack/react-router";
import { path, type Lang } from "@/lib/public/i18n";

/* eslint-disable @typescript-eslint/no-explicit-any */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { publicDb, siteOrigin } = await import("@/lib/public/db.server");
        const db = publicDb();
        const origin = await siteOrigin();
        const urls: { loc: string; lastmod?: string }[] = [];
        const add = (p: string, lastmod?: string | null) => urls.push({ loc: `${origin}${p}`, ...(lastmod ? { lastmod } : {}) });
        const langs: Lang[] = ["en", "es", "pt"];
        const [arts, partner, comps, people, ranks, inst, rev] = await Promise.all([
          db.from("public_editorial_articles").select("article_language,slug,updated_at,published_at,format").limit(5000),
          db.from("public_partner_articles").select("article_language,slug,updated_at,published_at").limit(5000),
          db.from("public_companies").select("slug").limit(5000),
          db.from("public_people").select("slug").limit(5000),
          db.from("public_rankings").select("slug,published_at").limit(1000),
          db.from("public_institutional_pages").select("page_language,page_key").limit(100),
          (db as any).rpc("public_revenue_ranking", {}),
        ]);
        for (const l of langs) {
          add(`/${l}`);
          for (const s of ["news", "companies", "people", "markets", "partner", "about", "newsletter"] as const) add(path(l, s));
          if ((arts.data ?? []).some((a: any) => a.article_language === l && a.format === "analysis")) add(path(l, "analysis"));
          if ((arts.data ?? []).some((a: any) => a.article_language === l)) add(path(l, "resources"));
          if ((ranks.data ?? []).length || (rev.data ?? []).length) add(path(l, "rankings"));
          if (l !== "pt" && (rev.data ?? []).length) add(`${path(l, "rankings")}/global-revenue`);
          for (const c of (comps.data ?? []) as any[]) add(path(l, "companies", c.slug));
          for (const p of (people.data ?? []) as any[]) add(path(l, "people", p.slug));
          for (const r of (ranks.data ?? []) as any[]) add(path(l, "data", r.slug), r.published_at);
        }
        for (const a of (arts.data ?? []) as any[]) add(path(a.article_language, "news", a.slug), a.updated_at ?? a.published_at);
        for (const a of (partner.data ?? []) as any[]) add(path(a.article_language, "partner", a.slug), a.updated_at ?? a.published_at);
        const keyToSection: Record<string, any> = { editorial_policy: "editorial-policy", sources_verification: "sources-verification", corrections_policy: "corrections-policy", partner_policy: "partner-policy", contact: "contact", privacy: "privacy", terms: "terms" };
        for (const p of (inst.data ?? []) as any[]) if (keyToSection[p.page_key]) add(path(p.page_language, keyToSection[p.page_key]));
        const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${esc(u.lastmod)}</lastmod>` : ""}</url>`).join("\n")}\n</urlset>\n`;
        return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=900" } });
      },
    },
  },
});
