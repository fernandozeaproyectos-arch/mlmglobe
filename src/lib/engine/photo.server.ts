// Server-only: picks an illustrative photo from Wikimedia Commons (public API, no key) for a new story.
// Accepts only CC0, Public Domain or CC BY (no SA/NC/ND/GFDL/unknown), with author, file page, file URL and license.
// Stores the 1200px copy in MLMGlobe storage. Returns null on any problem; the caller keeps the owned category cover.
import { CATEGORY_COVERS, coverFor, type EventType } from "./brief";
import { checkUrl, sniff, sha256 } from "@/lib/imports/editorial-images.server";

type Db = any; // service-role client
type Family = keyof typeof CATEGORY_COVERS;
const FAMILY: Record<string, Family> = Object.fromEntries(Object.entries(CATEGORY_COVERS).map(([k, v]) => [v, k as Family]));

// Object/place subjects only: no people, brands or facilities that could be tied to the story.
export const QUERIES: Record<Family, string> = {
  product: "cosmetics bottles still life", leadership: "office building facade", partnership: "documents desk pen",
  expansion: "city skyline", event: "empty auditorium seats", results: "stock market chart",
  regulation: "courthouse building", industry: "cardboard boxes warehouse",
};
const REJECT = /\b(people|person|persons|portrait|men|women|man|woman|girl|boy|crowd|selfie|logo|logos|trademark|brand|advertis|company|headquarters)\b/i;

const strip = (h: unknown) => String(h ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

/** Only CC0, Public Domain (mark) or CC BY x.x; everything else (SA, NC, ND, GFDL, unknown) is rejected. */
export function acceptableLicense(short: string, url: string): boolean {
  const s = short.trim().toLowerCase();
  if (!s || /sa|nc|nd|gfdl|fal|art libre|copyright|unknown/.test(s.replace(/public domain/g, ""))) return false;
  if (s === "cc0" || s === "public domain" || s === "pdm" || s === "public domain mark") return true;
  return /^cc by \d(\.\d)?$/.test(s) && /^https:\/\/creativecommons\.org\/licenses\/by\/\d/.test(url);
}

async function fetchImage(url: string): Promise<{ bytes: Uint8Array; mime: string }> {
  checkUrl(url, ["upload.wikimedia.org", "thumb.wikimedia.org"]);
  const r = await fetch(url, { headers: { "User-Agent": "MLMGlobe/1.0 (https://mlmglobe.com; hello@mlmglobe.com)" }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const b = new Uint8Array(await r.arrayBuffer());
  if (b.byteLength > 5 * 1024 * 1024) throw new Error("too large");
  return { bytes: b, mime: sniff(b) };
}

export async function stockCover(db: Db, type: EventType): Promise<string | null> {
  const fam = FAMILY[coverFor(type)] ?? "industry";
  try {
    const q = new URL("https://commons.wikimedia.org/w/api.php");
    q.search = new URLSearchParams({
      action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrlimit: "30",
      gsrsearch: `${QUERIES[fam]} filetype:bitmap haswbstatement:P275=Q6938433|P275=Q20007257|P275=Q14947546|P275=Q19125117|P275=Q18810333`, prop: "imageinfo", iiprop: "url|extmetadata|mime|size", iiurlwidth: "1200",
    }).toString();
    const r = await fetch(q, { headers: { "User-Agent": "MLMGlobe/1.0 (https://mlmglobe.com; hello@mlmglobe.com)" }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return null;
    const pages = Object.values(((await r.json()) as { query?: { pages?: Record<string, any> } }).query?.pages ?? {});
    for (const p of pages) {
      const ii = p?.imageinfo?.[0]; const m = ii?.extmetadata ?? {};
      if (!ii || !["image/jpeg", "image/png"].includes(ii.mime) || ii.width < 1200 || ii.width / ii.height < 1.3 || ii.width / ii.height > 2.2) continue;
      const lic = strip(m.LicenseShortName?.value), licUrl = strip(m.LicenseUrl?.value), author = strip(m.Artist?.value).slice(0, 120);
      const isPd = /^(cc0|public domain|pdm)/i.test(lic);
      if (!acceptableLicense(lic, licUrl) || !author || (!isPd && !licUrl) || !ii.descriptionurl || !ii.thumburl) continue;
      if (strip(m.Restrictions?.value)) continue; // trademark/personality rights etc.
      if (REJECT.test(`${p.title} ${strip(m.Categories?.value)} ${strip(m.ImageDescription?.value)}`)) continue;
      const page = String(ii.descriptionurl);
      const { data: used } = await db.from("media_assets").select("id").eq("image_source", page).limit(1);
      if (used?.length) continue; // never reuse a photo across stories
      const { bytes, mime } = await fetchImage(String(ii.thumburl));
      const id = crypto.randomUUID(); const ext = mime === "image/png" ? "png" : "jpg";
      const path = `${id}/article.${ext}`;
      const up = await db.storage.from("media-variants").upload(path, bytes, { contentType: mime });
      if (up.error) return null;
      const w = Number(ii.thumbwidth) || 1200, h = Number(ii.thumbheight) || 630;
      const v = { path, width: w, height: h };
      const credit = `${author} / Wikimedia Commons — ${lic}`;
      const { error } = await db.from("media_assets").insert({
        id, storage_path: path, mime_type: mime, variants: { article: v, card: v, social: v }, width: w, height: h,
        processing_status: "ready", rights_status: "licensed", image_source: page, credit,
        rights_basis: `${lic}${licUrl ? ` (${licUrl})` : ""} — Wikimedia Commons; license read from the file page metadata`,
        rights_internal_notes: `Automatic illustrative cover (${fam}) via Wikimedia Commons API on ${new Date().toISOString()}. File page ${page}; file ${ii.url}. Not a photo of the event.`,
        alt_en: `Illustrative image: ${QUERIES[fam]}`, alt_es: "Imagen ilustrativa, no del acontecimiento", alt_pt: "Imagem ilustrativa, não do acontecimento",
        caption_en: "Illustrative image. Photo", caption_es: "Imagen ilustrativa. Foto", caption_pt: "Imagem ilustrativa. Foto",
        content_sha256: await sha256(bytes),
      } as never);
      if (error) { await db.storage.from("media-variants").remove([path]); return null; }
      return id;
    }
    return null;
  } catch { return null; }
}
