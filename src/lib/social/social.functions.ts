import { requireArticlePhoto } from "./photo";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildCaption, SITE } from "./caption";
import { path } from "@/lib/public/i18n";

/* eslint-disable @typescript-eslint/no-explicit-any */
async function requireAdmin(sb: any, uid: string) {
  const { data } = await sb.from("profiles").select("role,active").eq("id", uid).maybeSingle();
  if (!data?.active || data.role !== "admin") throw new Error("Admins only.");
}

/** Creates a package for each published EN/ES/PT article with a rights-confirmed, ready photo and no package yet. */
export const generateSocialPackages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = context.supabase as any;
    await requireAdmin(sb, context.userId);
    const [{ data: arts, error }, { data: existing }] = await Promise.all([
      sb.from("articles").select("id,article_language,slug,title,dek,nature,media_assets!articles_featured_image_id_fkey(id,rights_status,processing_status,rights_internal_notes),article_topics(topics(name_en,name_es))")
        .eq("state", "published").in("article_language", ["en", "es", "pt"]).not("featured_image_id", "is", null),
      sb.from("social_packages").select("article_id"),
    ]);
    if (error) throw new Error(error.message);
    const have = new Set((existing ?? []).map((x: any) => x.article_id));
    const rows: any[] = []; const skipped: string[] = [];
    for (const a of arts ?? []) {
      if (have.has(a.id)) continue;
      const m = a.media_assets;
      try { requireArticlePhoto(m); } catch { skipped.push(a.slug); continue; }
      const url = `${SITE}${path(a.article_language, a.nature === "partner" ? "partner" : "news", a.slug)}`;
      const topics = (a.article_topics ?? []).map((t: any) => (a.article_language === "en" ? t.topics?.name_en : t.topics?.name_es ?? t.topics?.name_en)).filter(Boolean);
      rows.push({ article_id: a.id, public_url: url, ...buildCaption({ lang: a.article_language, title: a.title, dek: a.dek, url, topics }) });
    }
    if (rows.length) { const r = await sb.from("social_packages").insert(rows); if (r.error) throw new Error(r.error.message); }
    return { created: rows.length, skipped };
  });

/** Admin-only manual post of one approved package. */
export const postSocialPackage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { postPackage } = await import("./instagram.server");
    return await postPackage(supabaseAdmin, data.id);
  });

export const instagramStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { connectionStatus } = await import("./instagram.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return connectionStatus(supabaseAdmin);
  });

/** A secret is accepted only through an authenticated POST; never returned or logged. */
export const updateInstagramConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    token: z.string().trim().min(20, "Introduce un token válido").max(4096).regex(/^[A-Za-z0-9_.-]+$/, "Formato de token inválido"),
    username: z.string().trim().regex(/^@?[A-Za-z0-9_.]{1,30}$/, "Introduce el usuario de Instagram"),
  }).parse(data))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { updateInstagramCredentials } = await import("./instagram.server");
    return updateInstagramCredentials(supabaseAdmin, data.token, data.username, context.userId);
  });
