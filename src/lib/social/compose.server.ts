// Server-side version of the browser design in images.ts (photo, dark bottom gradient, blue top band,
// white logo, headline, red bar). Uses the WASM image library because the live runtime has no canvas.
type Admin = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const BUCKET = "media-variants";

export function wrapTitle(title: string, maxChars: number, maxLines = 5) {
  const lines: string[] = []; let cur = "";
  for (const w of title.split(/\s+/).filter(Boolean)) {
    const t = cur ? `${cur} ${w}` : w;
    if (t.length > maxChars && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = `${lines[maxLines - 1]!.replace(/\W*$/, "")}…`; }
  return lines;
}

async function compose(ph: typeof import("@cf-wasm/photon"), photo: Uint8Array, logoBytes: Uint8Array, W: number, H: number, title: string) {
  let img = ph.PhotonImage.new_from_byteslice(photo);
  const iw = img.get_width(), ih = img.get_height(), sr = iw / ih, tr = W / H;
  const sw = Math.round(sr > tr ? ih * tr : iw), sh = Math.round(sr > tr ? ih : iw / tr);
  const x = Math.floor((iw - sw) / 2), y = Math.floor((ih - sh) / 2);
  const c = ph.crop(img, x, y, x + sw, y + sh); img.free();
  img = ph.resize(c, W, H, ph.SamplingFilter.Lanczos3); c.free();
  const px = img.get_raw_pixels();
  const story = H > 1500;
  for (let yy = 0; yy < H; yy++) {
    const b = yy > H * 0.45 ? ((yy - H * 0.45) / (H * 0.55)) * 0.85 : 0; // bottom darkening
    const t = yy < 260 ? (1 - yy / 260) * 0.85 : 0; // top blue band rgb(3,57,106)
    if (!b && !t) continue;
    for (let xx = 0; xx < W; xx++) {
      const i = (yy * W + xx) * 4;
      for (let k = 0; k < 3; k++) {
        let v = px[i + k]! * (1 - b);
        v = v * (1 - t) + [3, 57, 106][k]! * t;
        px[i + k] = v;
      }
    }
  }
  const bottom = H - (story ? 260 : 140);
  for (let yy = bottom + 40; yy < bottom + 48; yy++) for (let xx = 70; xx < 190; xx++) {
    const i = (yy * W + xx) * 4; px[i] = 0x86; px[i + 1] = 0x1f; px[i + 2] = 0x35;
  }
  const out = new ph.PhotonImage(px, W, H); img.free();
  const lg0 = ph.PhotonImage.new_from_byteslice(logoBytes);
  const lw = 300, lh = Math.round(lw * (lg0.get_height() / lg0.get_width()));
  const lg = ph.resize(lg0, lw, lh, ph.SamplingFilter.Lanczos3); lg0.free();
  ph.watermark(out, lg, 70n, BigInt(story ? 160 : 60)); lg.free();
  const size = 60, lines = wrapTitle(title, Math.floor((W - 140) / (size * 0.52)));
  lines.forEach((l, i) => ph.draw_text_with_color(out, l, 70, bottom - (lines.length - i) * 74, size, new ph.Rgba(255, 255, 255, 255)));
  const jpg = out.get_bytes_jpeg(88); out.free();
  return jpg;
}

/** Makes the designed post + Story for a package from a photo already in storage. Returns null on any failure. */
export async function composeSocialImages(db: Admin, pkgId: string, photoPath: string, title: string, site: string) {
  try {
    // Kept out of the server bundle: bundling photon broke every page on the live site at startup.
    const spec = ["@cf-wasm", "photon"].join("/");
    const ph = (await import(/* @vite-ignore */ spec)) as typeof import("@cf-wasm/photon");
    const { default: logo } = await import("@/assets/mlm-logo-white.png.asset.json");
    const dl = await db.storage.from(BUCKET).download(photoPath);
    if (dl.error || !dl.data) return null;
    const photo = new Uint8Array(await dl.data.arrayBuffer());
    const lr = await fetch(`${site}${logo.url}`);
    if (!lr.ok) return null;
    const logoBytes = new Uint8Array(await lr.arrayBuffer());
    const out: string[] = [];
    for (const [k, w, h] of [["feed", 1080, 1350], ["story", 1080, 1920]] as const) {
      const p = `social/${pkgId}/${k}.jpg`;
      const r = await db.storage.from(BUCKET).upload(p, await compose(ph, photo, logoBytes, w, h, title), { contentType: "image/jpeg", upsert: true });
      if (r.error) return null;
      out.push(p);
    }
    return { feed_path: out[0]!, story_path: out[1]! };
  } catch { return null; }
}
