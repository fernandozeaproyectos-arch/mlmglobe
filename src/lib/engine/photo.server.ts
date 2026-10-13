// Server-only: picks a related Unsplash stock photo for a new story and stores web-ready copies in MLMGlobe storage.
// Unsplash resizes on its side (imgix), so no image library is needed on the worker. Returns null on any problem;
// the caller then keeps the owned category cover.
import { CATEGORY_COVERS, coverFor, type EventType } from "./brief";
import { checkUrl, sniff, sha256 } from "@/lib/imports/editorial-images.server";

type Db = any; // service-role client
type Family = keyof typeof CATEGORY_COVERS;

const FAMILY: Record<string, Family> = Object.fromEntries(Object.entries(CATEGORY_COVERS).map(([k, v]) => [v, k as Family]));
export const QUERIES: Record<Family, string> = {
  product: "beauty skincare products", leadership: "business executive office", partnership: "business handshake partnership",
  expansion: "city skyline business district", event: "conference stage audience", results: "financial report charts",
  regulation: "law justice courthouse", industry: "business team meeting",
};
const ALT: Record<Family, [string, string, string]> = {
  product: ["Stock photo of beauty and personal care products", "Foto de archivo de productos de belleza y cuidado personal", "Foto de arquivo de produtos de beleza e cuidados pessoais"],
  leadership: ["Stock photo of a business executive", "Foto de archivo de un ejecutivo de empresa", "Foto de arquivo de um executivo de empresa"],
  partnership: ["Stock photo of a business handshake", "Foto de archivo de un apretón de manos de negocios", "Foto de arquivo de um aperto de mão de negócios"],
  expansion: ["Stock photo of a city business district", "Foto de archivo de un distrito de negocios", "Foto de arquivo de um distrito comercial"],
  event: ["Stock photo of a conference audience", "Foto de archivo del público de una conferencia", "Foto de arquivo do público de uma conferência"],
  results: ["Stock photo of financial charts", "Foto de archivo de gráficos financieros", "Foto de arquivo de gráficos financeiros"],
  regulation: ["Stock photo of a courthouse", "Foto de archivo de un tribunal", "Foto de arquivo de um tribunal"],
  industry: ["Stock photo of a business meeting", "Foto de archivo de una reunión de negocios", "Foto de arquivo de uma reunião de negócios"],
};
const SIZES = { article: [1200, 630], card: [600, 315] } as const;

async function fetchImage(url: string): Promise<Uint8Array> {
  checkUrl(url, ["images.unsplash.com", "plus.unsplash.com"]);
  const r = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const b = new Uint8Array(await r.arrayBuffer());
  if (b.byteLength > 5 * 1024 * 1024) throw new Error("too large");
  if (sniff(b) !== "image/webp") throw new Error("not webp");
  return b;
}

/** Returns a licensed media id for this story, or null (caller falls back to the owned category cover). */
export async function stockCover(db: Db, type: EventType): Promise<string | null> {
  const key = process.env['UNSPLASH_ACCESS_KEY'];
  if (!key) return null;
  const fam = FAMILY[coverFor(type)] ?? "industry";
  try {
    const q = new URL("https://api.unsplash.com/search/photos");
    q.search = new URLSearchParams({ query: QUERIES[fam], orientation: "landscape", per_page: "30", content_filter: "high" }).toString();
    const r = await fetch(q, { headers: { Authorization: `Client-ID ${key}`, "Accept-Version": "v1" }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return null;
    const results = ((await r.json()) as { results?: any[] }).results ?? [];
    for (const p of results) {
      if (p?.premium || !p?.urls?.raw || !p?.links?.html) continue;
      const page = String(p.links.html).split("?")[0];
      const { data: used } = await db.from("media_assets").select("id").eq("image_source", page).limit(1);
      if (used?.length) continue; // never reuse the same photo across stories
      const id = crypto.randomUUID();
      const variants: Record<string, { path: string; width: number; height: number }> = {};
      let hash = "";
      for (const [name, [w, h]] of Object.entries(SIZES)) {
        const bytes = await fetchImage(`${p.urls.raw}&w=${w}&h=${h}&fit=crop&crop=entropy&fm=webp&q=80`);
        if (name === "article") hash = await sha256(bytes);
        const path = `${id}/${name}.webp`;
        const up = await db.storage.from("media-variants").upload(path, bytes, { contentType: "image/webp" });
        if (up.error) throw new Error(up.error.message);
        variants[name] = { path, width: w, height: h };
      }
      const art = variants['article']!; variants['social'] = art;
      const name = String(p.user?.name ?? "Unsplash photographer").slice(0, 120);
      const [en, es, pt] = ALT[fam];
      const { error } = await db.from("media_assets").insert({
        id, storage_path: art.path, mime_type: "image/webp", variants, width: 1200, height: 630,
        processing_status: "ready", rights_status: "licensed", image_source: page, credit: `${name} / Unsplash`,
        rights_basis: "Unsplash License (https://unsplash.com/license) — provider Unsplash",
        rights_internal_notes: `Automatic stock cover (${fam}) via Unsplash API on ${new Date().toISOString()}. Photo id ${p.id}; file ${p.urls.raw}. Not a photo of the event.`,
        alt_en: en, alt_es: es, alt_pt: pt, content_sha256: hash,
      } as never);
      if (error) { await db.storage.from("media-variants").remove(Object.values(SIZES).map((_, i) => `${id}/${Object.keys(SIZES)[i]}.webp`)); return null; }
      if (p.links.download_location) fetch(`${p.links.download_location}`, { headers: { Authorization: `Client-ID ${key}` } }).catch(() => {}); // Unsplash API requirement
      return id;
    }
    return null;
  } catch { return null; }
}
