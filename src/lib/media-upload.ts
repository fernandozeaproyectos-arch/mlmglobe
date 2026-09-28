import { supabase } from "@/integrations/supabase/client";
import { must } from "@/lib/articles";

export const ORIGINALS = "media-originals"; // private bucket
export const VARIANTS = "media-variants"; // optimized copies only
export const SIZES = { article: [1200, 0], card: [600, 400], social: [1200, 630] } as const;
export const MIME = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"];
export const RIGHTS = [
  ["rights_not_confirmed", "Rights NOT confirmed"],
  ["owned", "Owned"],
  ["licensed", "Licensed"],
  ["official_press_confirmed", "Official press/media asset — rights confirmed"],
] as const;

export type MediaMeta = {
  rights_status: string; image_source: string; rights_basis: string; credit: string;
  alt_en: string; alt_es: string; alt_pt: string; caption_en: string; caption_es: string; caption_pt: string; rights_internal_notes: string;
};
export const emptyMeta = (): MediaMeta => ({
  rights_status: "rights_not_confirmed", image_source: "", rights_basis: "", credit: "",
  alt_en: "", alt_es: "", alt_pt: "", caption_en: "", caption_es: "", caption_pt: "", rights_internal_notes: "",
});

async function makeVariant(img: ImageBitmap, w: number, h: number): Promise<{ blob: Blob; w: number; h: number }> {
  const tw = Math.min(w, img.width), th = h ? Math.round((tw * h) / w) : Math.round((img.height * tw) / img.width);
  const c = document.createElement("canvas"); c.width = tw; c.height = th;
  const ctx = c.getContext("2d")!;
  const sr = img.width / img.height, tr = tw / th;
  const sw = sr > tr ? img.height * tr : img.width, sh = sr > tr ? img.height : img.width / tr;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, tw, th);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encoding failed"))), "image/webp", 0.82));
  return { blob, w: tw, h: th };
}

/** Validates, stores the private original + WebP variants and records the media asset. Returns the new media id. */
export async function uploadMedia(file: File, m: MediaMeta): Promise<string> {
  if (!MIME.includes(file.type)) throw new Error(`Unsupported type ${file.type}.`);
  if (!m.rights_basis.trim()) throw new Error("Rights basis is required (license, commission, own photo, press kit with terms…).");
  if (file.size > 20 * 1024 * 1024) throw new Error("Maximum 20 MB.");
  const id = crypto.randomUUID();
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "img";
  const orig = `${id}/original.${ext}`;
  const up = await supabase.storage.from(ORIGINALS).upload(orig, file, { contentType: file.type });
  if (up.error) throw up.error;
  const bmp = await createImageBitmap(file);
  const variants: Record<string, { path: string; width: number; height: number }> = {};
  for (const [k, [w, h]] of Object.entries(SIZES)) {
    const v = await makeVariant(bmp, w, h);
    const path = `${id}/${k}.webp`;
    const r = await supabase.storage.from(VARIANTS).upload(path, v.blob, { contentType: "image/webp" });
    if (r.error) throw r.error;
    variants[k] = { path, width: v.w, height: v.h };
  }
  const n = (s: string) => s.trim() || null;
  const row = await must(supabase.from("media_assets").insert({
    storage_path: variants["article"]!.path, original_path: orig, mime_type: file.type, width: bmp.width, height: bmp.height, variants,
    rights_status: m.rights_status as never, image_source: n(m.image_source), rights_basis: m.rights_basis.trim(), credit: n(m.credit),
    rights_internal_notes: n(m.rights_internal_notes),
    alt_en: n(m.alt_en), alt_es: n(m.alt_es), alt_pt: n(m.alt_pt), caption_en: n(m.caption_en), caption_es: n(m.caption_es), caption_pt: n(m.caption_pt),
  } as never).select("id").single());
  return (row as { id: string }).id;
}

/** Short-lived private preview URL for the back office. */
export async function previewUrl(path: string) {
  const { data } = await supabase.storage.from(VARIANTS).createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}
