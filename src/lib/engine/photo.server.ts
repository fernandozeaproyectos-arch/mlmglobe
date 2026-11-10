// Server-only: picks an illustrative photo from Wikimedia Commons (public API, no key) for a story.
// Accepts only CC0, Public Domain or CC BY (no SA/NC/ND/GFDL/unknown), with author, file page, file URL and license.
// Stores the 1200px copy in MLMGlobe storage. Returns null on any problem; the caller keeps the owned category cover.
import { CATEGORY_COVERS, coverFor, type EventType } from "./brief";
import { visualAnchors, anchorQueries } from "./anchors";
import { photoMatchesQuery, openverseQueries } from "./photo-search";
import { checkUrl, sniff, sha256 } from "../imports/editorial-images.server";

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
/** Files rejected after visual review (visible third-party brand). */
export const EXCLUDED_FILES = new Set(["https://commons.wikimedia.org/wiki/File:Dark_violete_nail_polish_and_shimmer.jpg"]);
const REJECT = /\b(people|person|persons|portrait|men|women|man|woman|girl|boy|crowd|selfie|logo|logos|trademark|brand|advertis|company|headquarters|hq|salon|shop|store)\b/i;
const strip = (h: unknown) => String(h ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
const INSTITUTION = /\b(hotel|hotels|resort|inn|casino|university|universidad|college|school|academy|campus|stadium|arena|mall|store|shop|tower|plaza|museum|church|cathedral|airport|station|goods|outlet|inc|corp|corporation|ltd|llc|gmbh)\b/i;
/**
 * Context conflict: the metadata names a specific institution/building/place not present in the search query.
 * Rejects "Roosevelt Hotel", "Peak to Peak Charter School", "Hotel lobbies in New Orleans", "…, Lafayette, Colorado".
 */
export function contextConflict(meta: string, query: string): boolean {
  const q = query.toLowerCase(), t = meta.replace(/_/g, " ");
  const words = t.split(/[\s,;:()]+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    if (!INSTITUTION.test(words[i] ?? "")) continue;
    const near = [words[i - 2], words[i - 1], words[i + 1], words[i + 2] === "the" ? words[i + 3] : words[i + 2]].filter((w): w is string => !!w && /^[A-Z]/.test(w) && !/^(File|The|A|An)$/.test(w) && !/^(of|the)$/.test(w));
    if (near.some((w) => !q.includes(w.toLowerCase().replace(/[^a-zà-ÿ]/g, "")))) return true;
  }
  if (/\b(?:hotel|university|college|school|stadium|arena|campus)\s+(?:of\s+)?[A-Z]/.test(t)) return true;
  for (const m of t.matchAll(/\b(?:in|of|at)\s+((?:[A-Z][a-zé'’.-]+\s?){1,3})/g)) {
    const place = (m[1] ?? "").trim().toLowerCase();
    if (!["the", "a"].includes(place) && !q.includes(place)) return true;
  }
  for (const m of t.matchAll(/,\s*([A-Z][a-zé]+(?:\s[A-Z][a-zé]+)?)\s*,\s*([A-Z][a-zé]+(?:\s[A-Z][a-zé]+)?|USA|UK)\b/g)) {
    if (!q.includes((m[1] ?? "").toLowerCase())) return true;
  }
  return false;
}

/** Only CC0, Public Domain (mark) or CC BY x.x; everything else (SA, NC, ND, GFDL, unknown) is rejected. */
export function acceptableLicense(short: string, url: string): boolean {
  const s = short.trim().toLowerCase();
  if (!s || /sa|nc|nd|gfdl|fal|art libre|copyright|unknown/.test(s.replace(/public domain/g, ""))) return false;
  if (s === "cc0" || s === "public domain" || s === "pdm" || s === "public domain mark") return true;
  return /^cc by \d(\.\d)?$/.test(s) && /^https:\/\/creativecommons\.org\/licenses\/by\/\d/.test(url);
}

/** Localized alt text; a location photo says so explicitly. */
export function altTexts(query: string, loc: string) {
  return loc
    ? { alt_en: `Illustrative image of ${loc}`, alt_es: `Imagen ilustrativa de ${loc}`, alt_pt: `Imagem ilustrativa de ${loc}` }
    : { alt_en: `Illustrative image (${query}), not a photo of the event`, alt_es: `Imagen ilustrativa (${query}), no del acontecimiento`, alt_pt: `Imagem ilustrativa (${query}), não do acontecimento` };
}

export type CommonsPick = { pageid: number; title: string; author: string; authorUrl: string; page: string; original: string; thumb: string; license: string; licenseUrl: string; query: string; w: number; h: number };

/** First acceptable file for the queries (in order), skipping files already used by another story. */
export async function findCommons(queries: string[], isUsed: (page: string) => Promise<boolean>, max = 30): Promise<CommonsPick | null> {
  for (const query of queries) {
    const q = new URL("https://commons.wikimedia.org/w/api.php");
    q.search = new URLSearchParams({ action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrlimit: String(max), gsrsearch: `${query} filetype:bitmap ${LICENSES}`, prop: "imageinfo", iiprop: "url|extmetadata|mime|size", iiurlwidth: "1200" }).toString();
    const r = await fetch(q, { headers: UA, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!r) continue;
    if (!r.ok) continue;
    const payload = await r.json().catch(() => null) as { query?: { pages?: Record<string, any> } } | null;
    const pages = Object.values(payload?.query?.pages ?? {}).sort((a: any, b: any) => (a.index ?? 0) - (b.index ?? 0));
    for (const p of pages) {
      const ii = p?.imageinfo?.[0]; const m = ii?.extmetadata ?? {};
      if (!ii || !["image/jpeg", "image/png"].includes(ii.mime) || ii.width < 1200 || ii.width / ii.height < 1.3 || ii.width / ii.height > 2.2) continue;
      const license = strip(m.LicenseShortName?.value), licUrl = strip(m.LicenseUrl?.value).replace(/^http:/, "https:"), author = strip(m.Artist?.value).slice(0, 120);
      const isPd = /^(cc0|public domain|pdm)/i.test(license);
      if (!acceptableLicense(license, licUrl) || !author || (!isPd && !licUrl) || !ii.descriptionurl || !ii.thumburl) continue;
      if (strip(m.Restrictions?.value)) continue; // trademark/personality rights etc.
      const meta = `${p.title}. ${strip(m.Categories?.value).replace(/\|/g, ". ")}. ${strip(m.ImageDescription?.value)}. ${strip(m.ObjectName?.value)}`;
      if (REJECT.test(meta) || contextConflict(meta, query) || !photoMatchesQuery(meta, query)) continue;
      const page = String(ii.descriptionurl);
      if (EXCLUDED_FILES.has(page) || await isUsed(page)) continue;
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
export function commonsRow(p: CommonsPick, path: string, mime: string, w: number, h: number, story: string, loc = "") {
  const v = { path, width: w, height: h };
  const cap = `wm|${p.authorUrl}|${p.page}|${p.licenseUrl}|1||${loc}`;
  return {
    storage_path: path, mime_type: mime, variants: { article: v, card: v, social: v }, width: w, height: h,
    processing_status: "ready", rights_status: "licensed", image_source: p.page, credit: `${p.author} / Wikimedia Commons — ${p.license}`,
    rights_basis: `${p.license}${p.licenseUrl ? ` (${p.licenseUrl})` : ""} — Wikimedia Commons; license read from the file page metadata`,
    rights_internal_notes: JSON.stringify({ provider: "wikimedia_commons", pageid: p.pageid, title: p.title, author: p.author, author_url: p.authorUrl, file_page: p.page, original_url: p.original, license: p.license, license_url: p.licenseUrl, downloaded_at: new Date().toISOString(), query: p.query, modifications: "resized to 1200px width by Wikimedia thumbnailer", story }),
    ...altTexts(p.query, loc),
    caption_en: cap, caption_es: cap, caption_pt: cap,
  };
}

export async function stockCover(db: Db, type: EventType, story = "new automatic story", text = "", company?: string): Promise<string | null> {
  const fam = FAMILY[coverFor(type)] ?? "industry";
  const { queries, locations } = anchorQueries(visualAnchors(story, text, company), QUERIES[fam]);
  return (await storyPhoto(db, queries, story, locations))?.id ?? null; // Wikimedia, then Openverse; null keeps the category cover
}

// ---------------- Openverse (public API, no key): second source after Wikimedia Commons ----------------
export type OpenversePick = { id: string; title: string; author: string; authorUrl: string; repo: string; page: string; original: string; license: string; licenseUrl: string; query: string };
const OV_LICENSES: Record<string, string> = { cc0: "CC0", pdm: "Public Domain Mark", by: "CC BY" };

/** Openverse license accepted only when it is CC0, PDM or CC BY and the original page links that same license. */
export function openverseLicenseOk(r: { license?: string; license_url?: string }, landingHtml: string) {
  const lic = String(r.license ?? "").toLowerCase(), url = String(r.license_url ?? "");
  if (!OV_LICENSES[lic] || !/^https:\/\/creativecommons\.org\/(licenses\/by\/\d|publicdomain\/(zero|mark)\/)/.test(url)) return false;
  const key = url.replace(/^https:\/\//, "").replace(/\/?(legalcode)?$/, "");
  return landingHtml.includes(key); // the original page must show the same license
}

async function fetchCapped(url: string, max: number, accept: string) {
  const u = new URL(url); if (u.protocol !== "https:" || u.username || (u.port && u.port !== "443")) throw new Error("bad url");
  const r = await fetch(u, { headers: { ...UA, accept }, redirect: "follow", signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const b = new Uint8Array(await r.arrayBuffer()); if (b.byteLength > max) throw new Error("too large");
  return b;
}

/** Up to `queries.length` Openverse searches (Wikimedia excluded, already evaluated); first verified, unused, safe result. */
export async function findOpenverse(queries: string[], isUsed: (page: string) => Promise<boolean>): Promise<(OpenversePick & { bytes: Uint8Array; mime: string }) | null> {
  for (const query of openverseQueries(queries)) {
    const q = new URL("https://api.openverse.org/v1/images/");
    q.search = new URLSearchParams({ q: query, license: "cc0,pdm,by", excluded_source: "wikimedia", category: "photograph", aspect_ratio: "wide", size: "large", mature: "false", page_size: "20" }).toString();
    let results: any[] = [];
    try { const r = await fetch(q, { headers: UA, signal: AbortSignal.timeout(10_000) }); if (!r.ok) continue; results = ((await r.json()) as { results?: any[] }).results ?? []; } catch { continue; }
    for (const x of results) {
      const author = strip(x.creator).slice(0, 120), page = String(x.foreign_landing_url ?? "");
      if (!author || !/^https:\/\//.test(page) || !/^https:\/\//.test(String(x.url ?? "")) || x.mature) continue;
      const meta = `${x.title ?? ""}. ${(x.tags ?? []).map((t: { name: string }) => t.name).join(". ")}`;
      if (REJECT.test(meta) || contextConflict(meta, query) || !photoMatchesQuery(meta, query)) continue;
      if (await isUsed(page)) continue;
      try {
        const html = new TextDecoder().decode(await fetchCapped(page, 3_000_000, "text/html"));
        if (!openverseLicenseOk(x, html)) continue;
        const bytes = await fetchCapped(String(x.url), 8 * 1024 * 1024, "image/jpeg,image/png");
        const mime = sniff(bytes); if (mime === "image/webp") continue;
        const lic = `${OV_LICENSES[String(x.license).toLowerCase()]}${x.license_version && x.license !== "pdm" ? ` ${x.license_version}` : ""}`;
        return { id: String(x.id), title: strip(x.title).slice(0, 200), author, authorUrl: /^https:\/\//.test(String(x.creator_url ?? "")) ? String(x.creator_url) : "", repo: strip(x.source ?? x.provider).slice(0, 60), page, original: String(x.url), license: lic, licenseUrl: String(x.license_url), query, bytes, mime };
      } catch { continue; }
    }
  }
  return null;
}

/** Media row for an Openverse pick (caption "ov|authorUrl|pageUrl|licenseUrl|adapted|repo"). */
export function openverseRow(p: OpenversePick, path: string, mime: string, story: string, loc = "") {
  const v = { path, width: 1200, height: 630 };
  const cap = `ov|${p.authorUrl}|${p.page}|${p.licenseUrl}|1|${p.repo}|${loc}`;
  return {
    storage_path: path, mime_type: mime, variants: { article: v, card: v, social: v }, processing_status: "ready", rights_status: "licensed",
    image_source: p.page, credit: `${p.author} / ${p.repo}, via Openverse — ${p.license}`,
    rights_basis: `${p.license} (${p.licenseUrl}) — found via Openverse; license confirmed on the original page before download`,
    rights_internal_notes: JSON.stringify({ provider: "openverse", openverse_id: p.id, title: p.title, author: p.author, author_url: p.authorUrl, repository: p.repo, file_page: p.page, original_url: p.original, license: p.license, license_url: p.licenseUrl, query: p.query, downloaded_at: new Date().toISOString(), modifications: "displayed cropped to editorial format", story }),
    ...altTexts(p.query, loc),
    caption_en: cap, caption_es: cap, caption_pt: cap,
  };
}

/** Wikimedia (up to eight progressive searches) then Openverse (three diverse queries); null keeps the category cover. */
export async function storyPhoto(db: Db, queries: string[], story: string, locations: Record<string, string> = {}): Promise<{ id: string; provider: string; query: string; page: string } | null> {
  const used = async (page: string) => !!(await db.from("media_assets").select("id").eq("image_source", page).limit(1)).data?.length;
  try {
    const c = await findCommons(queries.slice(0, 8), used);
    if (c) {
      const { bytes, mime } = await fetchImage(c.thumb);
      const id = crypto.randomUUID(); const path = `${id}/article.${mime === "image/png" ? "png" : "jpg"}`;
      if (!(await db.storage.from("media-variants").upload(path, bytes, { contentType: mime })).error) {
        const { error } = await db.from("media_assets").insert({ id, ...commonsRow(c, path, mime, c.w, c.h, story, locations[c.query] ?? ""), content_sha256: await sha256(bytes) } as never);
        if (!error) return { id, provider: "wikimedia", query: c.query, page: c.page };
        await db.storage.from("media-variants").remove([path]);
      }
    }
  } catch { /* fall through to Openverse */ }
  try {
    const o = await findOpenverse(queries, used);
    if (!o) return null;
    const id = crypto.randomUUID(); const path = `${id}/article.${o.mime === "image/png" ? "png" : "jpg"}`;
    if ((await db.storage.from("media-variants").upload(path, o.bytes, { contentType: o.mime })).error) return null;
    const { error } = await db.from("media_assets").insert({ id, ...openverseRow(o, path, o.mime, story, locations[o.query] ?? ""), content_sha256: await sha256(o.bytes) } as never);
    if (error) { await db.storage.from("media-variants").remove([path]); return null; }
    return { id, provider: "openverse", query: o.query, page: o.page };
  } catch { return null; }
}

// Story-specific searches for the six priority stories (context only: no people, brands or the real venues).
export const STORY_QUERIES: Record<string, string[]> = {
  "669dc63e-c328-4820-a363-1606ba0e85fc": ["hotel lobby interior", "hotel room interior", "Grand Rapids skyline"],
  "fae1aca8-5407-4855-949c-950d067748b9": ["Monterrey Mexico skyline", "Monterrey city", "office interior"],
  "28b9187d-ef9d-4836-a7ab-a3f52b716216": ["manicure nails", "painted fingernails", "nail polish"],
  "149436d3-1c67-44e4-a6d4-1549595a9871": ["athletics running track", "sports nutrition food", "healthy meal"],
  "7df33fef-e893-45bb-87cf-53e8e5f3745e": ["Las Vegas skyline", "Las Vegas Strip night", "suburban houses"],
  "42d26646-a744-4e73-ab98-567d8cb801d6": ["hair care", "skincare cream", "cosmetics"],
};

/** Historical queue: published stories still on a category cover; max 8 per run, one attempt per story (EN+ES+PT share it). */
export async function photoBackfill(db: Db, limit = 8) {
  const covers = Object.values(CATEGORY_COVERS);
  const { data } = await db.from("articles").select("id,title,dek,body_html").eq("state", "published").eq("article_language", "en").in("featured_image_id", covers).order("published_at", { ascending: false }).limit(40);
  const { data: done } = await db.from("editorial_events").select("article_id").eq("event_type", "PHOTO_BACKFILL");
  const tried = new Set(((done ?? []) as { article_id: string }[]).map((d) => d.article_id));
  const out: Record<string, unknown>[] = [];
  for (const a of ((data ?? []) as { id: string; title: string; dek: string | null; body_html: string | null }[]).filter((x) => !tried.has(x.id)).sort((x, y) => Number(!!STORY_QUERIES[y.id]) - Number(!!STORY_QUERIES[x.id])).slice(0, Math.max(1, Math.min(limit, 8)))) {
    const { data: art } = await db.from("articles").select("featured_image_id").eq("id", a.id).maybeSingle();
    const fam = FAMILY[(art as { featured_image_id: string }).featured_image_id] ?? "industry";
    const anchored = anchorQueries(visualAnchors(a.title, `${a.dek ?? ""} ${strip(a.body_html)}`), QUERIES[fam]);
    const queries = STORY_QUERIES[a.id] ?? anchored.queries;
    const pick = await storyPhoto(db, queries, a.title, anchored.locations);
    const r: Record<string, unknown> = { article: a.id, title: a.title, queries, pick };
    if (pick) {
      const { data: tr } = await db.from("translations").select("target_article_id").eq("source_article_id", a.id);
      const ids = [a.id, ...((tr ?? []) as { target_article_id: string }[]).map((t) => t.target_article_id)];
      const { error } = await db.from("articles").update({ featured_image_id: pick.id } as never).in("id", ids);
      r["assigned"] = error ? `error: ${error.message.slice(0, 200)}` : ids.length;
    } else r["kept"] = "no safe, licensed, relevant photo found; category cover kept";
    await db.from("editorial_events").insert({ event_type: "PHOTO_BACKFILL", article_id: a.id, details: r } as never);
    out.push(r);
  }
  return { photo_backfill: out };
}
