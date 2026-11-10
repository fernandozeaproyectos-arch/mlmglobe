import { requireArticlePhoto } from "./photo";
import { supabase } from "@/integrations/supabase/client";
import { makeSocialImages } from "@/lib/social/images";

/** Browser-only: gives every approved package that still has the plain cover its designed post + Story. */
export async function designPendingPackages() {
  const { data } = await supabase.from("social_packages" as never)
    .select("id,status,feed_path,story_path,articles(title,media_assets!articles_featured_image_id_fkey(id,variants,rights_status,processing_status,rights_internal_notes))").in("status", ["approved", "ready"]).limit(20);
  let done = 0;
  for (const p of (data ?? []) as any[]) { // eslint-disable-line @typescript-eslint/no-explicit-any
    const plain = p.feed_path && (p.feed_path === p.story_path || !String(p.feed_path).startsWith("social/"));
    if (!plain || !p.articles?.title) continue;
    try {
      const r = await makeSocialImages(p.id, requireArticlePhoto(p.articles.media_assets).variants.article.path, p.articles.title);
      await supabase.from("social_packages" as never).update(r as never).eq("id", p.id);
      done++;
    } catch { /* keeps the plain cover */ }
  }
  return done;
}
