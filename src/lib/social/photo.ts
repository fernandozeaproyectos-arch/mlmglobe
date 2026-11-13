/* eslint-disable @typescript-eslint/no-explicit-any */
import { NEWS_COVER_LIBRARY } from "../engine/cover-library";
/** Only the article's own processed, rights-confirmed photo may be used for Instagram. */
export function requireArticlePhoto(m: any) {
  if (!m || Object.values(NEWS_COVER_LIBRARY).some(id => id === m.id) || /^a1b2c3d4-0000-4000-8000-000000000(?:001|002|2\d\d)$/.test(m.id ?? "") ||
      /"provider"\s*:\s*"(?:wikimedia_commons|openverse)"/.test(m.rights_internal_notes ?? "") ||
      !["owned", "licensed", "official_press_confirmed", "editorial_source"].includes(m.rights_status) || m.processing_status !== "ready") {
    throw new Error("Instagram requires this article's ready, rights-confirmed photograph; generic covers are not allowed.");
  }
  return m;
}

export function socialPhotoSource(media: any): string {
  const m = requireArticlePhoto(media);
  const native = [m.variants?.social?.path, m.variants?.article?.path, m.storage_path]
    .find((p) => typeof p === "string" && /\.(jpe?g|png)$/i.test(p));
  if (native) return native;
  if (/\.(jpe?g|png)$/i.test(m.original_path ?? "")) return `original:${m.original_path}`;
  throw new Error("The article photo needs a JPEG or PNG version before Instagram can prepare it.");
}

export function requirePhotoPath(path: string) {
  if (!path || path === "@neutral" || /a1b2c3d4-0000-4000-8000-000000000(?:001|002|2\d\d)/i.test(path))
    throw new Error("Instagram requires the article photograph; empty backgrounds and generic covers are not allowed.");
}
