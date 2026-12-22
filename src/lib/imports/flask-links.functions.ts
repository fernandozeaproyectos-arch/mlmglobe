import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { publicDb } from "@/lib/public/db.server";

export const resolveArchiveArticle = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ id: z.number().int().positive(), originalSlug: z.string().max(200).optional() }).parse(input))
  .handler(async ({ data }) => {
    const db = publicDb();
    let q = db.from("flask_import_links").select("article_id").eq("original_id", data.id).eq("language", "en");
    if (data.originalSlug) q = q.eq("original_slug", data.originalSlug);
    const link = await q.maybeSingle();
    if (link.error) throw new Error("Archive address unavailable");
    if (!link.data) return null;
    // The private mapping alone never grants access to an unpublished article.
    const mapped = await db.from("articles").select("slug").eq("id", link.data.article_id).eq("article_language", "en").in("state", ["published", "corrected"]).maybeSingle();
    if (mapped.error) throw new Error("Archive article unavailable");
    if (!mapped.data?.slug) return null;
    const article = await db.from("public_editorial_articles").select("slug").eq("slug", mapped.data.slug).eq("article_language", "en").maybeSingle();
    if (article.error) throw new Error("Archive article unavailable");
    return article.data?.slug ? `/en/news/${article.data.slug}` : null;
  });