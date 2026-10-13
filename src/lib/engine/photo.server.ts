// Server-only: picks an illustrative photo from Wikimedia Commons (public API, no key) for a story.
// Accepts only CC0, Public Domain or CC BY (no SA/NC/ND/GFDL/unknown), with author, file page, file URL and license.
// Stores the 1200px copy in MLMGlobe storage. Returns null on any problem; the caller keeps the owned category cover.
import { CATEGORY_COVERS, coverFor, type EventType } from "./brief";
import { checkUrl, sniff, sha256 } from "@/lib/imports/editorial-images.server";

type Db = any; // service-role client
type Family = keyof typeof CATEGORY_COVERS;
const FAMILY: Record<string, Family> = Object.fromEntries(Object.entries(CATEGORY_COVERS).map(([k, v]) => [v, k as Family]));
const UA = { "User-Agent": "MLMGlobe/1.0 (https://mlmglobe.com; hello@mlmglobe.com)" };
const LICENSES = "haswbstatement:P275=Q6938433|P275=Q20007257|P275=Q14947546|P275=Q19125117|P275=Q18810333";

// Object/place subjects only (no people, brands or facilities that could be tied to the story); tried in order.
export const QUERIES: Record<Family, string[]> = {
  product: ["cosmetics products", "skincare products"], leadership: ["office building facade"], partnership: ["contract signature documents"],
  expansion: ["city skyline"], event: ["empty auditorium seats"], results: ["stock market chart"],
  regulation: ["courthouse building"], industry: ["cardboard boxes warehouse"],
};
const REJECT = /\b(people|person|persons|portrait|men|women|man|woman|girl|boy|crowd|selfie|logo|logos|trademark|brand|advertis|company|headquarters|salon|shop|store)\b/i;
const strip = (h: unknown) => String(h ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

/** Only CC0, Public Domain (mark) or CC BY x.x; everything else (SA, NC, ND, GFDL, unknown) is rejected. */
export function acceptableLicense(short: string, url: string): boolean {
  const s = short.trim().toLowerCase();
  if (!s || /sa|nc|nd|gfdl|fal|art libre|copyright|unknown/.test(s.replace(/public domain/g, ""))) return false;
  if (s === "cc0" || s === "public domain" || s === "pdm" || s === "public domain mark") return true;
  return /^cc by \d(\.\d)?$/.test(s) && /^https:\/\/creativecommons\.org\/licenses\/by\/\d/.test(url);
}

export type CommonsPick = { pageid: number; title: string; author: string; authorUrl: string; page: string; original: string; thumb: string; license: string; licenseUrl: string; query: string; w: number; h: number };

/** First acceptable file for the queries (in order), skipping files already used by another story. */
export async function findCommons(queries: string[], isUsed: (page: string) => Promise<boolean>, max = 30): Promise<CommonsPick | null> {
  for (const query of queries) {
    const q = new URL("https://commons.wikimedia.org/w/api.php");
    q.search = new URLSearchParams({ action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrlimit: String(max), gsrsearch: `${query} filetype:bitmap ${LICENSES}`, prop: "imageinfo", iiprop: "url|extmetadata|mime|size", iiurlwidth: "1200" }).toString();
    const r = await fetch(q, { headers: UA, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) continue;
    const pages = Object.values(((await r.json()) as { query?: { pages?: Record<string, any> } }).query?.pages ?? {}).sort((a: any, b: any) => (a.index ?? 0) - (b.index ?? 0));
    for (const p of pages) {
      const ii = p?.imageinfo?.[0]; const m = ii?.extmetadata ?? {};
      if (!ii || !["image/jpeg", "image/png"].includes(ii.mime) || ii.width < 1200 || ii.width / ii.height < 1.3 || ii.width / ii.height > 2.2) continue;
      const license = strip(m.LicenseShortName?.value), licUrl = strip(m.LicenseUrl?.value).replace(/^http:/, "https:"), author = strip(m.Artist?.value).slice(0, 120);
      const isPd = /^(cc0|public domain|pdm)/i.test(license);
      if (!acceptableLicense(license, licUrl) || !author || (!isPd && !licUrl) || !ii.descriptionurl || !ii.thumburl) continue;
      if (strip(m.Restrictions?.value)) continue; // trademark/personality rights etc.
      if (REJECT.test(`${p.title} ${strip(m.Categories?.value)} ${strip(m.ImageDescription?.value)}`)) continue;
      const page = String(ii.descriptionurl);
      if (await isUsed(page)) continue;
      const href = String(m.Artist?.value ?? "").match(/href="([^"]+)"/)?.[1] ?? "";
      const authorUrl = href.startsWith("//") ? `https:${href}` : href.startsWith("/") ? `https://commons.wikimedia.org${href}` : /^https:\/\//.test(href) ? href : "";
      return { pageid: p.pageid, title: p.title, author, authorUrl, page, original: ii.url, thumb: ii.thumburl, license, licenseUrl: licUrl, query, w: Number(ii.thumbwidth) || 1200, h: Number(ii.thumbheight) || 630 };
    }
  }
  return null;
}

export async function fetchImage(url: string): Promise<{ bytes: Uint8Array; mime: string }> {
  checkUrl(url, ["upload.wikimedia.org", "thumb.wikimedia.org"]);
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const b = new Uint8Array(await r.arrayBuffer());
  if (b.byteLength > 5 * 1024 * 1024) throw new Error("too large");
  return { bytes: b, mime: sniff(b) };
}

/** Media row fields for a pick (credit + structured caption "wm|authorUrl|fileUrl|licenseUrl|adapted"). */
export function commonsRow(p: CommonsPick, path: string, mime: string, w: number, h: number, story: string) {
  const v = { path, width: w, height: h };
  const cap = `wm|${p.authorUrl}|${p.page}|${p.licenseUrl}|1`;
  return {
    storage_path: path, mime_type: mime, variants: { article: v, card: v, social: v }, width: w, height: h,
    processing_status: "ready", rights_status: "licensed", image_source: p.page, credit: `${p.author} / Wikimedia Commons — ${p.license}`,
    rights_basis: `${p.license}${p.licenseUrl ? ` (${p.licenseUrl})` : ""} — Wikimedia Commons; license read from the file page metadata`,
    rights_internal_notes: JSON.stringify({ provider: "wikimedia_commons", pageid: p.pageid, title: p.title, author: p.author, author_url: p.authorUrl, file_page: p.page, original_url: p.original, license: p.license, license_url: p.licenseUrl, downloaded_at: new Date().toISOString(), query: p.query, modifications: "resized to 1200px width by Wikimedia thumbnailer", story }),
    alt_en: `Illustrative image (${p.query}), not a photo of the event`, alt_es: `Imagen ilustrativa (${p.query}), no del acontecimiento`, alt_pt: `Imagem ilustrativa (${p.query}), não do acontecimento`,
    caption_en: cap, caption_es: cap, caption_pt: cap,
  };
}

export async function stockCover(db: Db, type: EventType, story = "new automatic story"): Promise<string | null> {
  const fam = FAMILY[coverFor(type)] ?? "industry";
  try {
    const p = await findCommons(QUERIES[fam], async (page) => !!(await db.from("media_assets").select("id").eq("image_source", page).limit(1)).data?.length);
    if (!p) return null;
    const { bytes, mime } = await fetchImage(p.thumb);
    const id = crypto.randomUUID(); const path = `${id}/article.${mime === "image/png" ? "png" : "jpg"}`;
    const up = await db.storage.from("media-variants").upload(path, bytes, { contentType: mime });
    if (up.error) return null;
    const { error } = await db.from("media_assets").insert({ id, ...commonsRow(p, path, mime, p.w, p.h, story), content_sha256: await sha256(bytes) } as never);
    if (error) { await db.storage.from("media-variants").remove([path]); return null; }
    return id;
  } catch { return null; }
}
