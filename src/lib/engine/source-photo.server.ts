import jpeg from "jpeg-js";
import { decode as decodePng } from "fast-png";
import { simpleBackground } from "./cover-audit";
import { sourceCoverCandidates, sourceImageDimensions } from "./source-photo";
import { checkUrl, sha256 } from "../imports/editorial-images.server";
import { titleMatches, lostArticlePath, wwwVariant } from "./evidence";
import { extractHtml } from "./evidence";
import { checkShape, dohResolver, isPrivateIp, registrable } from "../companies/site-check";

// Exact public hosts only, including each redirect. Never fetch arbitrary URLs from page metadata.
const HOSTS = ["directsellingnews.com", "businessforhome.org", "amwayglobal.com", "amway.com", "newsroom.marykay.com", "marykay.com", "prnewswire.com", "businesswire.com", "globenewswire.com", "i0.wp.com", "i1.wp.com", "i2.wp.com", "i3.wp.com", "mma.prnewswire.com", "mmx.prnewswire.com", "mms.businesswire.com", "ml.globenewswire.com"];
/* eslint-disable @typescript-eslint/no-explicit-any */
const MAX_BYTES = 8_000_000;
export async function fetchSourceAsset(url: string, accept: string, max = MAX_BYTES, deadline = Date.now() + 15_000, trustedHosts: string[] = []) {
  const signal = AbortSignal.timeout(Math.max(1, Math.min(15_000, deadline - Date.now())));
  for (let hop = 0; hop < 4; hop++) {
    // Old RSS links often still say http. Only upgrade to HTTPS on the same host.
    const parsed = new URL(url); if (parsed.protocol === "http:") parsed.protocol = "https:";
    url = parsed.href;
    checkUrl(url, [...HOSTS, ...trustedHosts]);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (!HOSTS.includes(host)) {
      checkShape(url);
      const addresses = await dohResolver()(parsed.hostname);
      if (!addresses.length || addresses.some(isPrivateIp)) throw new Error("Source cover host has no public address");
    }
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

/** Validate stored and freshly fetched photographs by the same rules. */
function validatePhotograph(bytes: Uint8Array) {
  if (bytes.length > MAX_BYTES) throw new Error("Source cover exceeds size limit");
  const dimensions = sourceImageDimensions(bytes);
  if (dimensions.width < 400 || dimensions.height < 240 || dimensions.width * dimensions.height > 4_000_000)
    throw new Error("Source cover dimensions are unsuitable");
  if(dimensions.mime==="image/jpeg") {
    const raster=jpeg.decode(bytes,{useTArray:true,maxResolutionInMP:4,maxMemoryUsageInMB:64});
    if(simpleBackground(raster.data,raster.width,raster.height,4)) throw new Error("Source image is a simple background, not a news photograph");
  } else if(dimensions.mime==="image/png") {
    const raster=decodePng(bytes);
    if(!raster.palette&&raster.depth===8&&simpleBackground(raster.data,raster.width,raster.height,raster.channels)) throw new Error("Source image is a simple background, not a news photograph");
  }
  return dimensions;
}

/** Explicit editorial source use, with provenance; never labelled owned, CC-licensed or a confirmed press license. */
export async function sourceArticlePhoto(db: any, signalId: string | null, articleId?: string, feedImage?: string | null): Promise<string> {
  let signal: any = null;
  let verifiedCitationWithoutTitle = false;
  let articleTitle: string | null = null;
  if (signalId) {
    const result = await db.from("watch_signals").select("id,url,headline,watchlist_items(label,status,verification_status,normalized_hostname)").eq("id", signalId).maybeSingle();
    if (result.error) throw new Error(result.error.message);
    signal = result.data;
  }
  if (articleId) {
    const article = await db.from("articles").select("primary_source_id,title").eq("id", articleId).maybeSingle();
    if (article.error) throw new Error(article.error.message);
    articleTitle = article.data?.title ?? null;
    let primarySourceId=article.data?.primary_source_id;
    if(!primarySourceId) {
      const attached=await db.from("article_sources").select("source_id").eq("article_id",articleId).eq("role","primary").maybeSingle();
      if(attached.error)throw new Error(attached.error.message);
      primarySourceId=attached.data?.source_id;
    }
    const source = primarySourceId ? await db.from("sources").select("url,source_title,publication_name,verification_status").eq("id", primarySourceId).maybeSingle() : { data: null };
    if (source.error) throw new Error(source.error.message);
    if (source.data?.verification_status === "verified") {
      verifiedCitationWithoutTitle = !source.data.source_title;
      signal = {
        url: source.data.url, headline: source.data.source_title,
        watchlist_items: { label: source.data.publication_name, status: "active", verification_status: "verified", normalized_hostname: new URL(source.data.url).hostname.replace(/^www\./, "") },
      };
    }
  }
  if (!signal?.url || (!signal.headline && !verifiedCitationWithoutTitle) || signal.watchlist_items?.verification_status !== "verified" || (!articleId && signal.watchlist_items?.status !== "active"))
    throw new Error("No verified originating source for this article photograph");
  const officialHost = signal.watchlist_items.normalized_hostname?.replace(/^www\./, "");
  const sourceHost = new URL(signal.url).hostname.replace(/^www\./, "");
  const trustedHosts: string[] = officialHost && sourceHost === officialHost ? [officialHost] : [];
  const { data: existing, error: lookupError } = await db.from("media_assets").select("id,rights_internal_notes,processing_status,rights_status,storage_path").eq("image_source", signal.url);
  if (lookupError) throw new Error(lookupError.message);
  for (const media of existing ?? []) {
    try {
      const notes = JSON.parse(media.rights_internal_notes ?? "{}");
      if (notes.provider === "article_source" && (signalId ? notes.signal_id === signalId : notes.article_id === articleId) && media.processing_status === "ready" && media.rights_status === "editorial_source" && media.storage_path) {
        // A ready database row can outlive its file. Never recycle a broken cover during repair.
        const stored = await db.storage.from("media-variants").download(media.storage_path);
        if (stored.error || !stored.data) continue;
        const dimensions = validatePhotograph(new Uint8Array(await stored.data.arrayBuffer()));
        if (dimensions.width >= 400 && dimensions.height >= 240) return media.id;
      }
    } catch { /* unrelated existing media is never reused */ }
  }
  const deadline = Date.now() + 25_000;
  if (!feedImage && signalId) {
    const evidence = await db.from("source_evidence").select("headings").eq("signal_id", signalId)
      .eq("content_format", "feed").eq("extraction_status", "ok").order("retrieved_at", { ascending: false }).limit(1).maybeSingle();
    if (evidence.error) throw new Error(evidence.error.message);
    feedImage = evidence.data?.headings?.[0]?.image_url;
  }
  const candidates: { url: string; page: string; credit: string }[] = [];
  if (feedImage && !verifiedCitationWithoutTitle) candidates.push({ url: feedImage, page: signal.url, credit: signal.watchlist_items.label });
  try {
    const loadArticle = async (url: string) => {
      const page = await fetchSourceAsset(url, "text/html", 3_000_000, Math.min(deadline, Date.now() + 10_000), trustedHosts);
      const html = new TextDecoder().decode(page.bytes);
      const article = extractHtml(html, page.url);
      const matches = !lostArticlePath(signal.url, page.url) && (!signal.headline || titleMatches(article.title, signal.headline));
      return { page, html, matches };
    };
    let { page, html, matches } = await loadArticle(signal.url);
    // Some legacy DSN citations use the bare host, which can resolve to its homepage.
    if (!matches && new URL(signal.url).hostname === "directsellingnews.com") {
      ({ page, html, matches } = await loadArticle(wwwVariant(signal.url)));
    }
    if (verifiedCitationWithoutTitle) {
      const requested = new URL(signal.url);
      const final = new URL(page.url);
      const samePath = requested.pathname.replace(/\/+$/, "") === final.pathname.replace(/\/+$/, "");
      const sameHost = requested.hostname.replace(/^www\./, "") === final.hostname.replace(/^www\./, "");
      if (requested.pathname === "/" || !samePath || !sameHost)
        throw new Error("The verified citation does not identify a specific source article");
      const exact = sourceCoverCandidates(html, page.url, signal.watchlist_items.label, undefined, true);
      if (!exact.length) throw new Error("No exact article photograph in verified citation metadata");
      candidates.push(...exact);
    } else {
      if (!matches) throw new Error("Source cover page does not match this news article");
      candidates.push(...sourceCoverCandidates(html, page.url, signal.watchlist_items.label, signal.headline));
    }
  } catch (error) { if (!candidates.length) throw error; }
  let lastError = "The source article has no usable cover photograph";
  for (const candidate of candidates.slice(0, 8)) {
    if (Date.now() >= deadline) break;
    const uploaded: string[] = [];
    try {
      const imageHost = new URL(candidate.url).hostname.replace(/^www\./, "");
      const imageHosts = trustedHosts.length && registrable(imageHost) === registrable(sourceHost) ? [...trustedHosts, imageHost] : trustedHosts;
      const image = await fetchSourceAsset(candidate.url, "image/jpeg,image/png,image/webp", MAX_BYTES, deadline, imageHosts);
      const dimensions = validatePhotograph(image.bytes);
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
        rights_internal_notes: JSON.stringify({ provider: "article_source", signal_id: signalId, article_id: articleId ?? null, source_page: candidate.page, original_url: image.url, sha256: await sha256(image.bytes), downloaded_at: new Date().toISOString() }),
        content_sha256: await sha256(image.bytes),
        alt_en: signal.headline ?? articleTitle ?? `Source photo: ${candidate.credit}`, alt_es: `Foto de portada de la noticia original de ${candidate.credit}`, alt_pt: `Foto de capa da notícia original de ${candidate.credit}`,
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

/** Full archive scan, every published language, with untouched stories before retrying failures. */
export async function sourcePhotoBackfill(db: any, limit = 20, deadline = Date.now()+120_000) {
  const articles: any[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await db.from("articles").select("id,title,published_at,article_language,primary_source_id,featured_image_id,media_assets!articles_featured_image_id_fkey(storage_path,mime_type,processing_status,rights_status,updated_at,rights_internal_notes)")
      .in("state", ["published", "corrected"]).eq("nature", "editorial").eq("format", "news")
      .order("id").range(offset, offset + 99);
    if (page.error) throw new Error(page.error.message);
    articles.push(...(page.data ?? []));
    if ((page.data ?? []).length < 100) break;
  }
  const needsPhoto = (article: any) => !article.featured_image_id
    || /^a1b2c3d4-0000-4000-8000-000000000(?:001|002|2\d\d)$/.test(article.featured_image_id)
    || /"provider"\s*:\s*"(?:wikimedia_commons|openverse|generated|category_cover|ai_generated|openai|dall-e|brand_cover)"/.test(article.media_assets?.rights_internal_notes ?? "")
    || (article.media_assets?.storage_path && /(?:^|\/)(?:placeholders?|category-covers?|generated-covers?)\/|(?:neutral|gradient|placeholder)\.(?:svg|png|webp|jpg)$/i.test(article.media_assets.storage_path))
    || (article.media_assets?.mime_type && !["image/jpeg", "image/png", "image/webp"].includes(article.media_assets.mime_type))
    || article.media_assets?.processing_status === "image_processing_pending"
    || article.media_assets?.rights_status === "rights_not_confirmed";
  const audits = new Map<string, boolean>();
  const uncertain = articles.filter((article) => !needsPhoto(article));
  const originalSourcePhoto = (article: any) => /"provider"\s*:\s*"article_source"/.test(article.media_assets?.rights_internal_notes ?? "");
  const fingerprint = (article: any) => `${article.featured_image_id}|${article.media_assets?.storage_path ?? ""}|${article.media_assets?.updated_at ?? ""}`;
  for (let offset=0;offset<uncertain.length;offset+=100) {
    const history=await db.from("editorial_events").select("article_id,details").eq("event_type","SOURCE_PHOTO_AUDIT")
      .gte("occurred_at", new Date(Date.now() - 86400_000).toISOString())
      .in("article_id",uncertain.slice(offset,offset+100).map((article)=>article.id)).order("occurred_at",{ascending:false}).limit(1000);
    if(history.error)throw new Error(history.error.message);
    const page=new Map(uncertain.slice(offset,offset+100).map((article)=>[article.id,article]));
    for (const event of history.data ?? []) {
      const article = page.get(event.article_id);
      if (audits.has(event.article_id) || event.details?.fingerprint !== fingerprint(article)) continue;
      if (event.details.needs_repair && originalSourcePhoto(article) && event.details.validator !== 2) continue;
      audits.set(event.article_id, !!event.details.needs_repair);
    }
  }
  let auditCount=0;
  for(const article of uncertain) {
    if(audits.has(article.id)||auditCount>=Math.max(1,Math.min(limit,8)) || Date.now()+15_000>=deadline)continue;
    let simple=true;
    try {
      const downloaded=await db.storage.from("media-variants").download(article.media_assets?.storage_path);
      if(downloaded.error||!downloaded.data)throw new Error("Legacy cover cannot be read");
      const bytes=new Uint8Array(await downloaded.data.arrayBuffer());
      const dimensions=sourceImageDimensions(bytes);
      if(bytes.length>MAX_BYTES||dimensions.width*dimensions.height>4_000_000)throw new Error("Legacy cover exceeds audit limits");
      if (dimensions.width < 400 || dimensions.height < 240) throw new Error("Legacy cover is too small");
      // Recheck source photos with the same validator used when storing them.
      // Indexed PNGs accepted at ingestion should not be repaired on every cycle.
      if (originalSourcePhoto(article)) {
        validatePhotograph(bytes);
        simple = false;
      } else if(dimensions.mime==="image/jpeg") {
        const decoded=jpeg.decode(bytes,{useTArray:true,maxResolutionInMP:4,maxMemoryUsageInMB:64});
        simple=simpleBackground(decoded.data,decoded.width,decoded.height,4);
      } else if(dimensions.mime==="image/png") {
        const decoded=decodePng(bytes);
        // Palette/unsupported sources remain due for exact-source replacement rather than being declared photographic.
        simple=decoded.palette||decoded.depth!==8?true:simpleBackground(decoded.data,decoded.width,decoded.height,decoded.channels);
      } else if (dimensions.mime === "image/webp") {
        simple = true;
      }
    } catch { /* missing/invalid/unsupported legacy files need the original article photo */ }
    const logged=await db.from("editorial_events").insert({event_type:"SOURCE_PHOTO_AUDIT",article_id:article.id,details:{fingerprint:fingerprint(article),needs_repair:simple,validator:2}});
    if(logged.error)throw new Error(logged.error.message);
    audits.set(article.id,simple);auditCount++;
  }
  const candidates = articles.filter((article)=>needsPhoto(article)||audits.get(article.id)===true);

  const failures = new Map<string, number>();
  for (let offset = 0; offset < candidates.length; offset += 100) {
    const history = await db.from("editorial_events").select("article_id,occurred_at,details").eq("event_type", "SOURCE_PHOTO_FAILED")
      .in("article_id", candidates.slice(offset, offset + 100).map((article) => article.id))
      .gte("occurred_at", new Date(Date.now() - 7 * 86400_000).toISOString()).order("occurred_at", { ascending: false }).limit(1000);
    if (history.error) throw new Error(history.error.message);
    for (const event of history.data ?? []) {
      const resolvedByNewLookup = event.details?.lookup_version !== 2 &&
        ["Source cover page does not match this news article", "No verified originating source for this article photograph"].includes(event.details?.error);
      if (!resolvedByNewLookup && !failures.has(event.article_id)) failures.set(event.article_id, Date.parse(event.occurred_at));
    }
  }
  candidates.sort((a,b) => (failures.get(a.id) ?? 0) - (failures.get(b.id) ?? 0) || (Date.parse(b.published_at ?? "") || 0) - (Date.parse(a.published_at ?? "") || 0));
  const results: Record<string, unknown>[] = [];
  const repairedIds = new Set<string>();
  for (const article of candidates) {
    if (results.length >= Math.max(1, Math.min(limit, 20)) || Date.now()+25_000>=deadline) break;
    if (repairedIds.has(article.id) || Date.now() - (failures.get(article.id) ?? 0) < 3600_000) continue;
    try {
      const signal = await db.from("watch_signals").select("id").eq("article_id", article.id).limit(1).maybeSingle();
      if (signal.error) throw new Error(signal.error.message);
      const cover = await sourceArticlePhoto(db, signal.data?.id ?? null, article.id);
      const translations = await db.from("translations").select("source_article_id,target_article_id")
        .or(`source_article_id.eq.${article.id},target_article_id.eq.${article.id}`);
      if (translations.error) throw new Error(translations.error.message);
      const ids = new Set([article.id]);
      for (const row of translations.data ?? []) { ids.add(row.source_article_id); ids.add(row.target_article_id); }
      const updateIds = candidates.filter((candidate) => ids.has(candidate.id)).map((candidate) => candidate.id);
      const updated = await db.from("articles").update({ featured_image_id: cover }).in("id", updateIds);
      if (updated.error) throw new Error(updated.error.message);
      for (const id of updateIds) repairedIds.add(id);
      const logged = await db.from("editorial_events").insert({ event_type: "SOURCE_PHOTO_ASSIGNED", article_id: article.id, signal_id: signal.data?.id ?? null, details: { cover, previous_cover: article.featured_image_id, versions: updateIds.length } });
      if (logged.error) throw new Error(logged.error.message);
      results.push({ article: article.id, cover, repaired: true, versions: updateIds.length });
    } catch (error) {
      const message = (error as Error).message.slice(0, 300);
      const logged = await db.from("editorial_events").insert({ event_type: "SOURCE_PHOTO_FAILED", article_id: article.id, details: { error: message, retry_after_minutes: 60, lookup_version: 2 } });
      if (logged.error) throw new Error(logged.error.message);
      results.push({ article: article.id, error: message });
    }
  }
  return { source_photos: results, scanned: articles.length, remaining: candidates.length - repairedIds.size + uncertain.filter((article)=>!audits.has(article.id)).length, audit_pending: uncertain.filter((article)=>!audits.has(article.id)).length, audited: auditCount, complete: candidates.length === repairedIds.size && uncertain.every((article)=>audits.has(article.id)) };
}
