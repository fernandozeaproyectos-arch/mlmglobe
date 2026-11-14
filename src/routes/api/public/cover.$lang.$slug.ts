import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { publicDb } from "@/lib/public/db.server";

/** Public views establish visibility before any source-photo recovery is attempted. */
export const Route = createFileRoute("/api/public/cover/$lang/$slug")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const p = z.object({ lang: z.enum(["en", "es", "pt"]), slug: z.string().regex(/^[a-z0-9-]{1,160}$/) }).safeParse(params);
        if (!p.success) return new Response("Not found", { status: 404 });
        const db = publicDb();
        let path: string | null = null;
        let visible = false; let editorial = false;
        for (const view of ["public_editorial_articles", "public_partner_articles"]) {
          const { data, error } = await db.from(view).select("image_path").eq("article_language", p.data.lang).eq("slug", p.data.slug).maybeSingle();
          if (error) return new Response("Cover unavailable", { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "30" } });
          if (data) { path = data.image_path; visible = true; editorial = view === "public_editorial_articles"; break; }
        }
        if (!visible) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { publicCover } = await import("@/lib/engine/public-cover.server");
          const cover = await publicCover(supabaseAdmin, p.data.lang, p.data.slug, path, editorial);
          if (cover) return new Response(cover.blob, { headers: { "Content-Type": cover.type, "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
        } catch { /* Provider/database failures stay retryable and never expose internal details. */ }
        return new Response("Cover temporarily unavailable", { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "30" } });
      },
    },
  },
});
