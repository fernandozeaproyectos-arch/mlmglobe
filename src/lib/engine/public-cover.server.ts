import { sourceImageDimensions } from "./source-photo";
import { sourceArticlePhoto } from "./source-photo.server";

/* eslint-disable @typescript-eslint/no-explicit-any */
const APPROVED = ["owned", "licensed", "official_press_confirmed", "editorial_source"];
const TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

async function storedCover(db: any, path: string | null) {
  if (!path) return null;
  const media = await db.from("media_assets").select("rights_status,storage_path,processing_status").eq("storage_path", path).maybeSingle();
  if (media.error) throw new Error(media.error.message);
  const type = TYPES[path.split('.').pop()?.toLowerCase() ?? ""];
  if (!media.data || !APPROVED.includes(media.data.rights_status) || media.data.processing_status !== "ready" || !type) return null;
  const file = await db.storage.from("media-variants").download(path);
  if (file.error || !file.data || file.data.size > 8_000_000) return null;
  try {
    const dimensions = sourceImageDimensions(new Uint8Array(await file.data.arrayBuffer()));
    if (dimensions.mime !== type || dimensions.width < 1 || dimensions.height < 1) return null;
    return { blob: file.data as Blob, type };
  } catch { return null; }
}

/** Called only after the anonymous public view has confirmed the article is public.
 * Recover a requested cover without needing a manual cron dispatch. All external
 * URLs still come from verified source records, never from request parameters.
 */
export async function publicCover(db: any, lang: string, slug: string, path: string | null, editorial: boolean) {
  const stored = await storedCover(db, path);
  if (stored) return stored;
  if (!editorial) return null;
  const article = await db.from("articles").select("id,featured_image_id").eq("article_language", lang).eq("slug", slug)
    .eq("nature", "editorial").eq("format", "news").in("state", ["published", "corrected"]).maybeSingle();
  if (article.error) throw new Error(article.error.message);
  if (!article.data) return null;
  const holder = crypto.randomUUID();
  const lease = await db.rpc("engine_acquire_media_lease", { p_holder: holder });
  if (lease.error) throw new Error(lease.error.message);
  if (!lease.data) return null;
  try {
    const recent = await db.from("editorial_events").select("occurred_at").eq("article_id", article.data.id)
      .eq("event_type", "SOURCE_PHOTO_FAILED").contains("details", { trigger: "public_cover_request" }).gte("occurred_at", new Date(Date.now() - 3600_000).toISOString()).limit(1);
    if (recent.error) throw new Error(recent.error.message);
    if (recent.data?.length) return null;
    const signal = await db.from("watch_signals").select("id").eq("article_id", article.data.id).limit(1).maybeSingle();
    if (signal.error) throw new Error(signal.error.message);
    const cover = await sourceArticlePhoto(db, signal.data?.id ?? null, article.data.id);
    let update = db.from("articles").update({ featured_image_id: cover }).eq("id", article.data.id);
    update = article.data.featured_image_id ? update.eq("featured_image_id", article.data.featured_image_id) : update.is("featured_image_id", null);
    const assigned = await update.select("id");
    if (assigned.error) throw new Error(assigned.error.message);
    if (!assigned.data?.length) return null; // An editor changed the cover while we fetched it.
    const asset = await db.from("media_assets").select("storage_path").eq("id", cover).maybeSingle();
    if (asset.error) throw new Error(asset.error.message);
    const result = await storedCover(db, asset.data?.storage_path ?? null);
    if (!result) throw new Error("Recovered cover cannot be read from storage");
    const logged = await db.from("editorial_events").insert({ event_type: "SOURCE_PHOTO_ASSIGNED", article_id: article.data.id,
      details: { cover, previous_cover: article.data.featured_image_id, trigger: "public_cover_request" } });
    if (logged.error) throw new Error(logged.error.message);
    return result;
  } catch (error) {
    await db.from("editorial_events").insert({ event_type: "SOURCE_PHOTO_FAILED", article_id: article.data.id,
      details: { error: (error as Error).message.slice(0, 300), retry_after_minutes: 60, trigger: "public_cover_request" } });
    return null;
  } finally {
    const released = await db.rpc("engine_release_media_lease", { p_holder: holder });
    if (released.error) throw new Error(released.error.message);
  }
}
