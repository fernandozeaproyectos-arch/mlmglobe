import { requirePhotoPath } from "./photo";
// Browser-only: draws the 1080×1350 post and 1080×1920 Story from the article's approved photo (no server image library).
import { supabase } from "@/integrations/supabase/client";
import { VARIANTS } from "@/lib/media-upload";
import logoWhite from "@/assets/mlm-logo-white.png.asset.json";

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const lines: string[] = []; let cur = "";
  for (const w of text.split(/\s+/)) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 5);
}

async function draw(img: ImageBitmap, logo: ImageBitmap, W: number, H: number, title: string) {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;
  const sr = img.width / img.height, tr = W / H;
  const sw = sr > tr ? img.height * tr : img.width, sh = sr > tr ? img.height : img.width / tr;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, W, H);
  const g = ctx.createLinearGradient(0, H * 0.45, 0, H);
  g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.85)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 64px Georgia, serif";
  const lines = wrap(ctx, title, W - 140);
  const bottom = H - (H > 1500 ? 260 : 140);
  lines.forEach((l, i) => ctx.fillText(l, 70, bottom - (lines.length - 1 - i) * 78));
  const top = ctx.createLinearGradient(0, 0, 0, 260);
  top.addColorStop(0, "rgba(3,57,106,0.85)"); top.addColorStop(1, "rgba(3,57,106,0)");
  ctx.fillStyle = top; ctx.fillRect(0, 0, W, 260);
  const lw = 300, lh = lw * (logo.height / logo.width);
  ctx.drawImage(logo, 70, H > 1500 ? 160 : 60, lw, lh);
  ctx.fillStyle = "#861F35"; ctx.fillRect(70, bottom + 40, 120, 8);
  return new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encoding failed"))), "image/jpeg", 0.9));
}

/** Makes both images, stores them, and returns their paths. Removes partial files on failure. */
export async function makeSocialImages(pkgId: string, photoPath: string, title: string) {
  requirePhotoPath(photoPath);
  const { data, error } = await supabase.storage.from(VARIANTS).download(photoPath);
  if (error || !data) throw error ?? new Error("Could not read the article photo.");
  const bmp = await createImageBitmap(data);
  const logo = await createImageBitmap(await (await fetch(logoWhite.url)).blob());
  const done: string[] = [];
  try {
    for (const [k, w, h] of [["feed", 1080, 1350], ["story", 1080, 1920]] as const) {
      const p = `social/${pkgId}/photo-v2/${k}.jpg`;
      const r = await supabase.storage.from(VARIANTS).upload(p, await draw(bmp, logo, w, h, title), { contentType: "image/jpeg", upsert: true });
      if (r.error) throw r.error;
      done.push(p);
    }
  } catch (e) {
    if (done.length) await supabase.storage.from(VARIANTS).remove(done);
    throw e;
  }
  return { feed_path: done[0]!, story_path: done[1]! };
}
