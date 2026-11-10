import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { publicDb } from "@/lib/public/db.server";

/**
 * Serves ONLY the web-ready cover copy of a PUBLISHED article, and only when its rights are cleared.
 * The storage path comes from the public article view (published articles only), never from the caller,
 * so private originals and unrelated files can never be requested through this endpoint.
 */
const APPROVED = ["owned", "licensed", "official_press_confirmed", "editorial_source"];

export const Route = createFileRoute("/api/public/cover/$lang/$slug")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const p = z.object({ lang: z.enum(["en", "es", "pt"]), slug: z.string().regex(/^[a-z0-9-]{1,160}$/) }).safeParse(params);
        if (!p.success) return new Response("Not found", { status: 404 });
        const db = publicDb();
        let path: string | null = null;
        for (const view of ["public_editorial_articles", "public_partner_articles"]) {
          const { data } = await db.from(view).select("image_path").eq("article_language", p.data.lang).eq("slug", p.data.slug).maybeSingle();
          const ip = (data as { image_path?: string | null } | null)?.image_path;
          if (ip) { path = ip; break; }
        }
        if (!path) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: m } = await supabaseAdmin.from("media_assets").select("rights_status,storage_path").eq("storage_path", path).maybeSingle();
        const type = path.endsWith(".webp") ? "image/webp" : path.endsWith(".jpg") ? "image/jpeg" : path.endsWith(".png") ? "image/png" : null;
        if (!m || !APPROVED.includes(m.rights_status as string) || m.storage_path !== path || !type) {
          return new Response("Not found", { status: 404 });
        }
        const { data: blob, error } = await supabaseAdmin.storage.from("media-variants").download(path);
        if (error || !blob) return new Response("Not found", { status: 404 });
        return new Response(blob, { headers: { "Content-Type": type, "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
      },
    },
  },
});
