// Server-only: secure download, validation, storage and variants for editorial-batch images.
// Mirrors the editor's browser pipeline (src/lib/media-upload.ts): same buckets, paths, sizes, center-crop and WebP.
import { PhotonImage, SamplingFilter, crop, resize } from "@cf-wasm/photon";

type Admin = any; // service-role Supabase client (passed in by the caller after the admin check)

export const ORIGINALS = "media-originals";
export const VARIANTS = "media-variants";
export const SIZES = { article: [1200, 0], card: [600, 400], social: [1200, 630] } as const;

export const LIMITS = { maxBytes: 15 * 1024 * 1024, timeoutMs: 15_000, maxRedirects: 3, minSide: 200, maxSide: 12_000 };
const PROVIDERS = {
  unsplash: { image: ["images.unsplash.com", "plus.unsplash.com"], page: ["unsplash.com"] },
  pexels: { image: ["images.pexels.com"], page: ["pexels.com"] },
} as const;
type Provider = keyof typeof PROVIDERS;

export type ImageSpec = {
  direct_image_url: string; source_page_url: string; photographer_name: string; provider_name: string;
  license_name: string; license_url: string; alt_text_en: string; alt_text_es: string; alt_text_pt: string;
};

function providerOf(name: string): Provider {
  const p = name.trim().toLowerCase();
  if (p === "unsplash" || p === "pexels") return p;
  throw new Error(`provider_name must be Unsplash or Pexels (got "${name}")`);
}

/** Rejects anything that is not plain HTTPS on an allowlisted host (blocks IPs, localhost, ports, credentials, file:). */
export function checkUrl(raw: string, hosts: readonly string[]): URL {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("invalid URL"); }
  if (u.protocol !== "https:") throw new Error("only HTTPS is accepted");
  if (u.username || u.password) throw new Error("credentials in URL are not accepted");
  if (u.port && u.port !== "443") throw new Error("non-standard port is not accepted");
  const h = u.hostname.toLowerCase().replace(/^www\./, "");
  if (!hosts.includes(h)) throw new Error("host not authorized");
  return u;
}

export function canonicalPage(raw: string, provider: Provider): string {
  const u = checkUrl(raw, PROVIDERS[provider].page);
  const path = u.pathname.replace(/\/+$/, "");
  if (!path || path === "") throw new Error("source_page_url must point to a photo page");
  return `https://${u.hostname.toLowerCase().replace(/^www\./, "")}${path}`;
}

export function sniff(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
  if (b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  throw new Error("file is not a JPEG, PNG or WebP image");
}

/** Downloads with manual redirects (each hop re-validated), a total timeout and a hard size cap. */
export async function safeDownload(raw: string, provider: Provider, fetchImpl: typeof fetch = fetch): Promise<Uint8Array> {
  const signal = AbortSignal.timeout(LIMITS.timeoutMs);
  let url = checkUrl(raw, PROVIDERS[provider].image);
  for (let hop = 0; ; hop++) {
    const r = await fetchImpl(url.toString(), { redirect: "manual", signal, headers: { accept: "image/jpeg,image/png,image/webp" } });
    if (r.status >= 300 && r.status < 400) {
      if (hop >= LIMITS.maxRedirects) throw new Error("too many redirects");
      const loc = r.headers.get("location");
      if (!loc) throw new Error("redirect without location");
      url = checkUrl(new URL(loc, url).toString(), PROVIDERS[provider].image);
      continue;
    }
    if (!r.ok || !r.body) throw new Error(`download failed (HTTP ${r.status})`);
    const len = Number(r.headers.get("content-length") ?? 0);
    if (len > LIMITS.maxBytes) throw new Error("file too large");
    const reader = r.body.getReader(); const parts: Uint8Array[] = []; let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.byteLength;
      if (n > LIMITS.maxBytes) { await reader.cancel(); throw new Error("file too large"); }
      parts.push(value);
    }
    const out = new Uint8Array(n); let o = 0;
    for (const p of parts) { out.set(p, o); o += p.byteLength; }
    return out;
  }
}

export async function sha256(b: Uint8Array) {
  const d = await crypto.subtle.digest("SHA-256", b as unknown as ArrayBuffer);
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Same geometry as makeVariant() in media-upload.ts: cap width, keep or force ratio, center crop. */
export function makeVariants(bytes: Uint8Array) {
  const img = PhotonImage.new_from_byteslice(bytes);
  const W = img.get_width(), H = img.get_height();
  try {
    if (Math.min(W, H) < LIMITS.minSide || Math.max(W, H) > LIMITS.maxSide) throw new Error(`unsupported dimensions ${W}x${H}`);
    const out: Record<string, { bytes: Uint8Array; width: number; height: number }> = {};
    for (const [k, [w, h]] of Object.entries(SIZES)) {
      const tw = Math.min(w, W), th = h ? Math.round((tw * h) / w) : Math.round((H * tw) / W);
      const sr = W / H, tr = tw / th;
      const sw = sr > tr ? H * tr : W, sh = sr > tr ? H : W / tr;
      const x = Math.round((W - sw) / 2), y = Math.round((H - sh) / 2);
      const c = crop(img, x, y, Math.round(x + sw), Math.round(y + sh));
      const r = resize(c, tw, th, SamplingFilter.Lanczos3);
      out[k] = { bytes: r.get_bytes_webp(), width: tw, height: th };
      c.free(); r.free();
    }
    return { width: W, height: H, variants: out };
  } finally { img.free(); }
}

function validateSpec(s: ImageSpec) {
  for (const k of ["direct_image_url", "source_page_url", "photographer_name", "provider_name", "license_name", "license_url", "alt_text_en", "alt_text_es", "alt_text_pt"] as const)
    if (typeof s?.[k] !== "string" || !s[k].trim()) throw new Error(`image.${k} is required`);
  try { if (new URL(s.license_url).protocol !== "https:") throw 0; } catch { throw new Error("image.license_url must be an HTTPS URL"); }
}

export async function findExisting(admin: Admin, col: "image_source" | "content_sha256", v: string): Promise<string | null> {
  const { data, error } = await admin.from("media_assets").select("id").eq(col, v).order("created_at").limit(1);
  if (error) throw new Error(error.message);
  return data?.[0]?.id ?? null;
}

/** Returns an existing media id (reuse by canonical page URL, then by file fingerprint) or creates one. */
export async function prepareImage(admin: Admin, s: ImageSpec, batchId: string, authorizedBy: string, fetchImpl?: typeof fetch) {
  validateSpec(s);
  const provider = providerOf(s.provider_name);
  checkUrl(s.direct_image_url, PROVIDERS[provider].image);
  const page = canonicalPage(s.source_page_url, provider);
  const byUrl = await findExisting(admin, "image_source", page);
  if (byUrl) return { media_id: byUrl, created: false, reused_by: "source_page_url" as const, downloaded: false };

  const bytes = await safeDownload(s.direct_image_url, provider, fetchImpl);
  const mime = sniff(bytes);
  const hash = await sha256(bytes);
  const byHash = await findExisting(admin, "content_sha256", hash);
  if (byHash) return { media_id: byHash, created: false, reused_by: "file_fingerprint" as const, downloaded: true };

  const v = makeVariants(bytes); // decoding also proves the file is a real image
  const id = crypto.randomUUID();
  const ext = mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : "webp";
  const orig = `${id}/original.${ext}`;
  const uploaded: [string, string][] = [];
  try {
    const up = await admin.storage.from(ORIGINALS).upload(orig, bytes, { contentType: mime });
    if (up.error) throw new Error(up.error.message);
    uploaded.push([ORIGINALS, orig]);
    const variants: Record<string, { path: string; width: number; height: number }> = {};
    for (const [k, x] of Object.entries(v.variants)) {
      const path = `${id}/${k}.webp`;
      const r = await admin.storage.from(VARIANTS).upload(path, x.bytes, { contentType: "image/webp" });
      if (r.error) throw new Error(r.error.message);
      uploaded.push([VARIANTS, path]);
      variants[k] = { path, width: x.width, height: x.height };
    }
    const { error } = await admin.from("media_assets").insert({
      id, storage_path: variants["article"]!.path, original_path: orig, mime_type: mime, width: v.width, height: v.height, variants,
      rights_status: "rights_not_confirmed", // declared in the manifest, not independently verified
      image_source: page, credit: `${s.photographer_name.trim()} / ${s.provider_name.trim()}`,
      rights_basis: `${s.license_name.trim()} — ${s.license_url.trim()} (declared in import manifest; not independently verified)`,
      rights_internal_notes: `Editorial import batch ${batchId}. Provider: ${s.provider_name.trim()}. Direct file: ${s.direct_image_url}`,
      alt_en: s.alt_text_en.trim(), alt_es: s.alt_text_es.trim(), alt_pt: s.alt_text_pt.trim(),
      content_sha256: hash, created_by: authorizedBy,
    });
    if (error) throw new Error(error.message);
    return { media_id: id, created: true, reused_by: null, downloaded: true };
  } catch (e) {
    for (const [b, p] of uploaded) await admin.storage.from(b).remove([p]);
    throw e;
  }
}

/** Ids of rows that still point at a media asset, optionally ignoring a set of article ids. */
export async function mediaReferences(admin: Admin, mediaId: string, ignoreArticles: string[] = []) {
  const [a, t, s] = await Promise.all([
    admin.from("articles").select("id").eq("featured_image_id", mediaId),
    admin.from("topics").select("id").eq("fallback_image_id", mediaId),
    admin.from("editorial_settings").select("id").eq("default_article_image_id", mediaId),
  ]);
  for (const r of [a, t, s]) if (r.error) throw new Error(r.error.message);
  return [...a.data.filter((x: { id: string }) => !ignoreArticles.includes(x.id)).map((x: { id: string }) => `article:${x.id}`),
    ...t.data.map((x: { id: string }) => `topic:${x.id}`), ...s.data.map((x: { id: string }) => `settings:${x.id}`)];
}

/** Deletes a media asset created by a batch: every stored file first, then the row. */
export async function deleteMedia(admin: Admin, mediaId: string) {
  const { data, error } = await admin.from("media_assets").select("original_path,variants").eq("id", mediaId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return false;
  const vs = Object.values((data.variants ?? {}) as Record<string, { path: string }>).map((x) => x.path);
  if (vs.length) { const r = await admin.storage.from(VARIANTS).remove(vs); if (r.error) throw new Error(r.error.message); }
  if (data.original_path) { const r = await admin.storage.from(ORIGINALS).remove([data.original_path]); if (r.error) throw new Error(r.error.message); }
  const d = await admin.from("media_assets").delete().eq("id", mediaId);
  if (d.error) throw new Error(d.error.message);
  return true;
}

async function readBatch(admin: Admin, batchId: string) {
  const { data, error } = await admin.from("editorial_import_batches").select("*").eq("batch_id", batchId).maybeSingle();
  if (error) throw new Error(error.message);
  return data as { status: string; log: Record<string, any> } | null;
}

/** Image step + existing import_editorial_batch. A failed image rejects only its story. Repeats never download. */
export async function runEditorialImport(admin: Admin, manifest: any, fetchImpl?: typeof fetch) {
  const batchId = String(manifest?.batch_id ?? "").trim();
  if (!batchId) throw new Error("batch_id is required");
  if (await readBatch(admin, batchId)) {
    const { data, error } = await admin.rpc("import_editorial_batch", { p: manifest });
    if (error) throw new Error(error.message);
    return { ...data, images: [] };
  }
  const images: any[] = []; const imgExc: any[] = []; const stories: any[] = [];
  for (const st of manifest.stories ?? []) {
    if (!st.image) { stories.push(st); continue; }
    if (st.image_id) { imgExc.push({ story_key: st.story_key, reason: "give either image or image_id, not both" }); continue; }
    try {
      const r = await prepareImage(admin, st.image, batchId, manifest.authorized_by, fetchImpl);
      images.push({ story_key: st.story_key, ...r });
      const { image: _omit, ...rest } = st;
      stories.push({ ...rest, image_id: r.media_id });
    } catch (e) { imgExc.push({ story_key: st.story_key, reason: `image: ${(e as Error).message}` }); }
  }
  if (!stories.length) {
    for (const i of images.filter((x) => x.created)) await deleteMedia(admin, i.media_id);
    return { batch_id: batchId, already_processed: false, groups_created: 0, exceptions: imgExc, images: [] };
  }
  const { data, error } = await admin.rpc("import_editorial_batch", { p: { ...manifest, stories } });
  if (error) {
    for (const i of images.filter((x) => x.created)) await deleteMedia(admin, i.media_id);
    throw new Error(error.message);
  }
  // Images created for stories the database rejected are removed right away.
  const createdIds = [...new Set(images.filter((x) => x.created).map((x) => x.media_id))];
  const keep: string[] = [];
  for (const id of createdIds) { if ((await mediaReferences(admin, id)).length) keep.push(id); else await deleteMedia(admin, id); }
  const b = await readBatch(admin, batchId);
  const log = { ...(b?.log ?? {}),
    images_created: keep, images_reused_by_import: [...new Set(images.filter((x) => !x.created).map((x) => x.media_id))],
    image_steps: images, exceptions: [...((b?.log?.exceptions as any[]) ?? []), ...imgExc] };
  const u = await admin.from("editorial_import_batches").update({ log }).eq("batch_id", batchId);
  if (u.error) throw new Error(u.error.message);
  return { ...data, groups_rejected: (data.groups_rejected ?? 0) + imgExc.length, exceptions: log.exceptions, images, images_created: keep };
}

/** Existing rollback_editorial_batch, then compensation for files: only images this batch created and nobody else uses. */
export async function rollbackEditorialImport(admin: Admin, batchId: string) {
  const before = await readBatch(admin, batchId);
  if (!before) return { batch_id: batchId, found: false };
  const batchArticles: string[] = (before.log?.articles ?? []).map((a: any) => a.article_id);
  const outside: Record<string, string[]> = {};
  for (const id of (before.log?.images_created ?? []) as string[]) {
    const refs = await mediaReferences(admin, id, batchArticles);
    if (refs.length) outside[id] = refs;
  }
  const { data, error } = await admin.rpc("rollback_editorial_batch", { p_batch_id: batchId });
  if (error) throw new Error(error.message);
  const after = await readBatch(admin, batchId);
  if (after?.status !== "rolled_back") return { ...data, images_deleted: [], images_kept: [] };
  const done: string[] = after.log?.images_deleted ?? [];
  const deleted: string[] = []; const kept: any[] = [];
  for (const id of (after.log?.images_created ?? []) as string[]) {
    if (done.includes(id)) continue;
    if (outside[id] || (await mediaReferences(admin, id)).length) { kept.push({ id, reason: "used outside this batch", refs: outside[id] }); continue; }
    if (await deleteMedia(admin, id)) deleted.push(id);
  }
  if (deleted.length || kept.length) {
    const u = await admin.from("editorial_import_batches").update({ log: { ...after.log, images_deleted: [...done, ...deleted], images_kept: kept } }).eq("batch_id", batchId);
    if (u.error) throw new Error(u.error.message);
  }
  return { ...data, images_deleted: deleted, images_kept: kept };
}
