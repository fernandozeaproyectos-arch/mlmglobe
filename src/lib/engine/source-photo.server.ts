import { sourceCoverCandidates, sourceImageDimensions } from "./source-photo";
import { checkUrl, sha256 } from "../imports/editorial-images.server";
import { titleMatches, lostArticlePath } from "./evidence";
import { extractHtml } from "./evidence";

// Exact public hosts only, including each redirect. Never fetch arbitrary URLs from page metadata.
const HOSTS = ["directsellingnews.com", "businessforhome.org", "amwayglobal.com", "amway.com", "newsroom.marykay.com", "marykay.com", "prnewswire.com", "businesswire.com", "globenewswire.com", "i0.wp.com", "i1.wp.com", "i2.wp.com", "i3.wp.com", "mma.prnewswire.com", "mms.businesswire.com", "ml.globenewswire.com"];
/* eslint-disable @typescript-eslint/no-explicit-any */
const MAX_BYTES = 8_000_000;
export async function fetchSourceAsset(url: string, accept: string, max = MAX_BYTES, deadline = Date.now() + 15_000) {
  const signal = AbortSignal.timeout(Math.max(1, Math.min(15_000, deadline - Date.now())));
  for (let hop = 0; hop < 4; hop++) {
    checkUrl(url, HOSTS);
    const response = await fetch(url, { redirect: "manual", signal, headers: { accept, "user-agent": "MLMGlobe/1.0 (+editorial source cover)" } });
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new Error("Source cover redirect has no location");
      url = new URL(location, url).href;
      continue;
    }
    if (!response.ok) throw new Error(`Source cover HTTP ${response.status}`);
    if (Number(response.headers.get("content-length") ?? 0) > max) throw new Error("Source cover exceeds size limit");
    if (!response.body) throw new Error("Source cover is empty");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > max) throw new Error("Source cover exceeds size limit");
        chunks.push(value);
      }
    } finally { await reader.cancel().catch(() => undefined); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return { bytes, url };
  }
  throw new Error("Too many source cover redirects");
}

/** Explicit editorial source use, with provenance; never labelled owned, CC-licensed or a confirmed press license. */
export async function sourceArticlePhoto(db: any, signalId: string): Promise<string> {
  const { data: signal, error } = await db.from("watch_signals").select("id,url,headline,watchlist_items(label,status,verification_status)").eq("id", signalId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!signal?.url || signal.watchlist_items?.verification_status !== "verified" || signal.watchlist_items?.status !== "active")
    throw new Error("No active verified source for this article photograph");
  const { data: existing, error: lookupError } = await db.from("media_assets").select("id,rights_internal_notes,processing_status,rights_status").eq("image_source", signal.url);
  if (lookupError) throw new Error(lookupError.message);
  for (const media of existing ?? []) {
    try {
      const notes = JSON.parse(media.rights_internal_notes ?? "{}");
      if (notes.provider === "article_source" && notes.signal_id === signalId && media.processing_status === "ready" && media.rights_status === "editorial_source") return media.id;
    } catch { /* unrelated existing media is never reused */ }
  }
  const deadline = Date.now() + 25_000;
  const page = await fetchSourceAsset(signal.url, "text/html", 3_000_000, deadline);
  const html = new TextDecoder().decode(page.bytes);
  const article = extractHtml(html, page.url);
  if (lostArticlePath(signal.url, page.url) || !titleMatches(article.title, signal.headline))
    throw new Error("Source cover page does not match this news article");
  const candidates = sourceCoverCandidates(html, page.url, signal.watchlist_items.label, signal.headline);
  let lastError = "The source article has no usable cover photograph";
  for (const candidate of candidates.slice(0, 2)) {
    if (Date.now() >= deadline) break;
    const uploaded: string[] = [];
    try {
      const image = await fetchSourceAsset(candidate.url, "image/jpeg,image/png,image/webp", MAX_BYTES, deadline);
      const dimensions = sourceImageDimensions(image.bytes);
      if (dimensions.width < 400 || dimensions.height < 240 || dimensions.width * dimensions.height > 4_000_000)
        throw new Error("Source cover dimensions are unsuitable");
      const id = crypto.randomUUID();
      const path = `${id}/article.${dimensions.mime === "image/png" ? "png" : dimensions.mime === "image/webp" ? "webp" : "jpg"}`;
      const variant = { path, width: dimensions.width, height: dimensions.height };
      const bucket = db.storage.from("media-variants");
      const upload = await bucket.upload(path, image.bytes, { contentType: dimensions.mime });
      if (upload.error) throw new Error(upload.error.message);
      uploaded.push(path);
      const inserted = await db.from("media_assets").insert({
        id, storage_path: path, mime_type: dimensions.mime, width: dimensions.width, height: dimensions.height,
        variants: { article: variant, card: variant, social: variant }, processing_status: "ready",
        rights_status: "editorial_source", image_source: signal.url, credit: candidate.credit,
        rights_basis: "Attributed reproduction of the cited article cover, requested by the site owner; no ownership or open license asserted.",
        rights_internal_notes: JSON.stringify({ provider: "article_source", signal_id: signalId, source_page: candidate.page, original_url: image.url, sha256: await sha256(image.bytes), downloaded_at: new Date().toISOString() }),
        content_sha256: await sha256(image.bytes),
        alt_en: signal.headline, alt_es: `Foto de portada de la noticia original de ${candidate.credit}`, alt_pt: `Foto de capa da notícia original de ${candidate.credit}`,
        caption_en: `Source photo: ${candidate.credit}`, caption_es: `Foto de la fuente: ${candidate.credit}`, caption_pt: `Foto da fonte: ${candidate.credit}`,
      });
      if (inserted.error) throw new Error(inserted.error.message);
      return id;
    } catch (error) {
      if (uploaded.length) await db.storage.from("media-variants").remove(uploaded);
      lastError = (error as Error).message;
    }
  }
  throw new Error(lastError);
}

/** Repair already published generic/illustrative covers from their exact originating articles. */
export async function sourcePhotoBackfill(db: any, limit = 2) {
  const { data: articles, error } = await db.from("articles").select("id,title,featured_image_id,media_assets!articles_featured_image_id_fkey(rights_internal_notes)")
    .eq("state", "published").eq("article_language", "en").eq("nature", "editorial").eq("format", "news")
    .order("published_at", { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  const results: Record<string, unknown>[] = [];
  for (const article of articles ?? []) {
    if (results.length >= Math.max(1, Math.min(limit, 4))) break;
    const generic = !article.featured_image_id || /^a1b2c3d4-0000-4000-8000-000000000(?:001|002|2\d\d)$/.test(article.featured_image_id)
      || /"provider"\s*:\s*"(?:wikimedia_commons|openverse)"/.test(article.media_assets?.rights_internal_notes ?? "");
    if (!generic) continue;
    const { data: previous, error: historyError } = await db.from("editorial_events").select("occurred_at").eq("event_type", "SOURCE_PHOTO_FAILED").eq("article_id", article.id).order("occurred_at", { ascending: false }).limit(1).maybeSingle();
    if (historyError) throw new Error(historyError.message);
    if (previous && Date.now() - Date.parse(previous.occurred_at) < 3600_000) continue;
    try {
      const { data: signal, error: signalError } = await db.from("watch_signals").select("id").eq("article_id", article.id).maybeSingle();
      if (signalError) throw new Error(signalError.message);
      if (!signal) throw new Error("No originating signal for this article cover");
      const cover = await sourceArticlePhoto(db, signal.id);
      const { data: translations, error: translationsError } = await db.from("translations").select("target_article_id").eq("source_article_id", article.id);
      if (translationsError) throw new Error(translationsError.message);
      const ids = [article.id, ...(translations ?? []).map((row: any) => row.target_article_id)];
      const updated = await db.from("articles").update({ featured_image_id: cover }).in("id", ids);
      if (updated.error) throw new Error(updated.error.message);
      const logged = await db.from("editorial_events").insert({ event_type: "SOURCE_PHOTO_ASSIGNED", article_id: article.id, signal_id: signal.id, details: { cover, previous_cover: article.featured_image_id, versions: ids.length } });
      if (logged.error) throw new Error(logged.error.message);
      results.push({ article: article.id, cover, repaired: true });
    } catch (error) {
      const message = (error as Error).message.slice(0, 300);
      const logged = await db.from("editorial_events").insert({ event_type: "SOURCE_PHOTO_FAILED", article_id: article.id, details: { error: message, retry_after_minutes: 60 } });
      if (logged.error) throw new Error(logged.error.message);
      results.push({ article: article.id, error: message });
    }
  }
  return { source_photos: results };
}
