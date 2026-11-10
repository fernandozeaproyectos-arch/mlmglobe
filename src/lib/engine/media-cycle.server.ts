import type { SupabaseClient } from "@supabase/supabase-js";

/** Media has its own lease and scheduler; provider failures cannot stop web publication. */
export async function runMediaCycle(db: SupabaseClient) {
  const holder = crypto.randomUUID();
  const { data: acquired, error } = await db.rpc("engine_acquire_media_lease", { p_holder: holder });
  if (error) throw new Error(error.message);
  if (!acquired) return { skipped: "media worker is already running" };
  const result: Record<string, unknown> = {};
  try {
    try {
      result["photos"] = await (await import("./source-photo.server")).sourcePhotoBackfill(db, 20);
    } catch (error) { result["photo_error"] = (error as Error).message.slice(0, 300); }
    try {
      result["instagram"] = await (await import("../social/instagram.server")).autoPrepare(db);
    } catch (error) { result["instagram_error"] = (error as Error).message.slice(0, 300); }
    const logged = await db.from("editorial_events").insert({ event_type: "NEWS_MEDIA_CYCLE", details: result });
    if (logged.error) throw new Error(logged.error.message);
    return result;
  } finally {
    const released = await db.rpc("engine_release_media_lease", { p_holder: holder });
    if (released.error) throw new Error(released.error.message);
  }
}
