// Server-only Instagram posting. Never posts unless: article published, public link answers 200,
// package approved by an admin, both images present, not already posted, service not paused.
type Admin = any; // eslint-disable-line @typescript-eslint/no-explicit-any
// IGAA… tokens come from "Instagram API with Instagram Login" and use graph.instagram.com.
const GRAPH = "https://graph.instagram.com/v21.0";

import { SOCIAL_LOOKBACK_DAYS, socialRetryDue, socialRetryAt, instagramAuthError } from "./recovery";
import { socialPhotoSource } from "./photo";
import { instagramCredentials } from "./credentials.server";

async function graph(path: string, params: Record<string, string>, method: "GET" | "POST" = "POST") {
  const q = new URLSearchParams(params);
  const headers: Record<string, string> = {};
  if (method === "GET" && params["access_token"]) {
    headers["Authorization"] = `Bearer ${params["access_token"]}`;
    q.delete("access_token");
  }
  const r = await fetch(`${GRAPH}/${path}${method === "GET" ? `?${q}` : ""}`, method === "POST" ? { method, body: q, signal: AbortSignal.timeout(20000) } : { headers, signal: AbortSignal.timeout(20000) });
  const body = await r.text();
  if (!r.ok) throw new Error(`Instagram [${r.status}]: ${(params["access_token"] ? body.replaceAll(params["access_token"], "[redacted]") : body).slice(0, 300)}`);
  return JSON.parse(body);
}

/** Admin status probe: validates the actual account/token with Meta, without publishing. */
export async function connectionStatus(db?: Parameters<typeof instagramCredentials>[0]) {
  try {
    const { token, account } = await instagramCredentials(db);
    const profile = await graph(account, { fields: "id,username", access_token: token }, "GET");
    // A successful lookup validates this configured account. Meta can return an app-scoped
    // id distinct from the professional account ID used in the publishing URL.
    if (!profile.id || !profile.username) throw new Error("Instagram did not return a valid account profile");
    return { connected: true, username: String(profile.username), error: null };
  } catch (e) { return { connected: false, username: null, error: (e as Error).message }; }
}

/** Only called after admin authentication. Validate the token before replacing stored credentials. */
export async function updateInstagramCredentials(db: any, token: string, expectedUsername: string, actorId: string) {
  // Do not echo Graph request/response bodies: this endpoint receives a secret.
  let profile: { user_id?: string; username?: string };
  try { profile = await graph("me", { fields: "user_id,username", access_token: token }, "GET"); }
  catch { throw new Error("Instagram rechazó el token o no pudo validarlo. La conexión anterior no se ha cambiado."); }
  const username = expectedUsername.replace(/^@/, "").trim().toLowerCase();
  if (!profile.user_id || !/^\d+$/.test(String(profile.user_id)) || profile.username?.toLowerCase() !== username) {
    throw new Error("El token no corresponde al usuario de Instagram indicado. La conexión anterior no se ha cambiado.");
  }
  try {
    const { error } = await db.rpc("social_save_instagram_credentials", { p_token: token, p_account: String(profile.user_id), p_username: profile.username, p_actor: actorId });
    if (error) throw new Error("save failed");
  } catch { throw new Error("No se pudo guardar la conexión segura. Comprueba que la migración de Instagram esté aplicada."); }
  return { connected: true, username: profile.username };
}

async function publish(account: string, token: string, params: Record<string, string>, saved?: { id?: string | null; remember: (id: string) => Promise<void> }) {
  const c = saved?.id ? { id: saved.id } : await graph(`${account}/media`, { ...params, access_token: token });
  if (saved && !saved.id) await saved.remember(c.id);
  let finished = false;
  for (let i = 0; i < 10; i++) {
    const s = await graph(c.id, { fields: "status_code", access_token: token }, "GET");
    if (s.status_code === "PUBLISHED") throw new Error("Container was already published; awaiting feed reconciliation");
    if (s.status_code === "FINISHED") { finished = true; break; }
    if (["ERROR", "EXPIRED"].includes(s.status_code)) throw new Error("Instagram could not process the image.");
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (!finished) throw new Error("Instagram container is not ready after polling; publication was not attempted.");
  return (await graph(`${account}/media_publish`, { creation_id: c.id, access_token: token })).id as string;
}

const log = (db: Admin, package_id: string | null, action: string, detail: object) =>
  db.from("social_post_log").insert({ package_id, action, detail });

/** Search the earlier attempt window before reusing/creating a container after an interrupted run. */
async function existingFeed(account: string, token: string, pkg: any) {
  const cutoff = Date.parse(pkg.created_at ?? pkg.articles?.published_at ?? new Date(Date.now() - SOCIAL_LOOKBACK_DAYS * 86400_000).toISOString());
  const deadline = Date.now() + 15_000;
  const cursors = new Set<string>();
  let after = "";
  while (Date.now() < deadline) {
    const page = await graph(`${account}/media`, { fields: "id,caption,permalink,timestamp", limit: "100", ...(after ? { after } : {}), access_token: token }, "GET");
    const matches = (page.data ?? []).filter((media: any) => media.caption?.includes(pkg.public_url));
    if (matches.length) return matches[0];
    const oldest = (page.data ?? []).map((media: any) => Date.parse(media.timestamp)).filter(Number.isFinite);
    if (!page.paging?.next || (oldest.length && Math.min(...oldest) < cutoff)) return null;
    after = page.paging?.cursors?.after ?? "";
    if (!after || cursors.has(after)) throw new Error("Could not finish Instagram reconciliation; posting deferred");
    cursors.add(after);
  }
  throw new Error("Instagram reconciliation time budget reached; posting deferred");
}

export async function postPackage(db: Admin, id: string) {
  const { token, account } = await instagramCredentials(db);
  const { data: s, error: settingsError } = await db.from("social_settings").select("*").eq("id", 1).single();
  if (settingsError) throw new Error(settingsError.message);
  if (s?.paused) throw new Error("Posting is paused after repeated errors. Resume it in Social first.");
  const { data: p, error } = await db.from("social_packages").select("*, articles(state,title,published_at,media_assets!articles_featured_image_id_fkey(id,storage_path,original_path,variants,rights_status,processing_status,rights_internal_notes))").eq("id", id).single();
  if (error || !p) throw new Error("Package not found.");
  if (p.ig_feed_id) throw new Error("Already posted.");
  if (p.status !== "approved" && p.status !== "failed") throw new Error(`Package is ${p.status}, not approved.`);
  if (!p.approved_by || !p.feed_path || !p.story_path) throw new Error("Package needs both images and an approval.");
  if (!["published", "corrected"].includes(p.articles?.state)) throw new Error("Article is not published.");
  // Reconcile an earlier attempt before retrying. A successful Instagram post must never be duplicated.
  if (p.attempts > 0) {
    const media = await existingFeed(account, token, p);
    if (media) {
      const saved = await db.from("social_packages").update({ status: "posted", ig_feed_id: media.id, ig_permalink: media.permalink ?? null, posted_at: media.timestamp ?? new Date().toISOString(), last_error: null, next_attempt_at: null }).eq("id", id).is("ig_feed_id", null);
      if (saved.error) throw new Error(saved.error.message);
      await log(db, id, "reconciled", { feedId: media.id });
      return { feedId: media.id, storyId: p.ig_story_id ?? null };
    }
    if (p.feed_container_id) {
      const container = await graph(p.feed_container_id, { fields: "status_code", access_token: token }, "GET");
      if (container.status_code === "PUBLISHED") throw new Error("Instagram has published this container; waiting for reconciliation");
      const changedPhoto = p.source_media_id !== p.articles?.media_assets?.id;
      if (changedPhoto && container.status_code === "IN_PROGRESS") throw new Error("Earlier image is still processing; waiting for reconciliation");
      if (["ERROR", "EXPIRED"].includes(container.status_code) || (changedPhoto && container.status_code === "FINISHED")) {
        const cleared = await db.from("social_packages").update({ feed_container_id: null }).eq("id", id).is("ig_feed_id", null).in("status", ["approved", "failed"]);
        if (cleared.error) throw new Error(cleared.error.message);
        p.feed_container_id = null;
      }
    }
  }

  const source = socialPhotoSource(p.articles?.media_assets);
  const live = await fetch(p.public_url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(15000) });
  if (live.status !== 200) throw new Error(`Public link not confirmed (HTTP ${live.status}).`);
  // Atomic claim: prevents two runs posting the same package.
  const { data: claimed } = await db.from("social_packages").update({ status: "posting", attempts: p.attempts + 1, posting_started_at: new Date().toISOString(), next_attempt_at: null })
    .eq("id", id).in("status", ["approved", "failed"]).is("ig_feed_id", null).select("id");
  if (!claimed?.length) throw new Error("Already being posted or posted.");
  let publishedFeedId: string | null = null;
  try {
    // Rebuild even legacy approved packages before posting: old files may contain a neutral cover.
    const { composeSocialImages } = await import("./compose.server");
    const designs = await composeSocialImages(db, id, source, p.articles.title, (await import("./caption")).SITE);
    const savedImages = await db.from("social_packages").update({ ...designs, source_media_id: p.articles.media_assets.id }).eq("id", id).eq("status", "posting").is("ig_feed_id", null);
    if (savedImages.error) throw new Error(savedImages.error.message);
    Object.assign(p, designs);
    const urls = await db.storage.from("media-variants").createSignedUrls([p.feed_path, p.story_path], 3600);
    if (urls.error) throw new Error(urls.error.message);
    if (urls.data?.length !== 2 || urls.data.some((u: any) => u.error || !u.signedUrl)) throw new Error("Feed/Story image signing failed; check stored image paths");
    const [feedUrl, storyUrl] = urls.data.map((u: { signedUrl: string }) => u.signedUrl);
    const { normalizeCaption } = await import("./caption");
    const feedId = await publish(account, token, { image_url: feedUrl, caption: normalizeCaption(p.caption) }, {
      id: p.feed_container_id,
      remember: async (containerId) => {
        const saved = await db.from("social_packages").update({ feed_container_id: containerId }).eq("id", id).eq("status", "posting");
        if (saved.error) throw new Error(`Could not save Instagram container: ${saved.error.message}`);
      },
    });
    publishedFeedId = feedId;
    const recorded = await db.from("social_packages").update({ ig_feed_id: feedId }).eq("id", id);
    if (recorded.error) throw new Error(`Feed was published but its ID could not be saved: ${recorded.error.message}`);
    let storyId: string | null = null;
    // Stories sometimes fail with "Media ID is not available" when Instagram is still processing; wait and retry once.
    for (let attempt = 1; attempt <= 2 && !storyId; attempt++) {
      try { storyId = await publish(account, token, { image_url: storyUrl, media_type: "STORIES" }); }
      catch (e) {
        await log(db, id, "story_failed", { error: (e as Error).message, attempt });
        if (attempt === 1) await new Promise((r) => setTimeout(r, 10000));
      }
    }
    const link = await graph(feedId, { fields: "permalink", access_token: token }, "GET").catch(() => ({}));
    await db.from("social_packages").update({ status: "posted", ig_story_id: storyId, ig_permalink: link.permalink ?? null, posted_at: new Date().toISOString(), last_error: null }).eq("id", id);
    await db.from("social_settings").update({ consecutive_failures: 0, updated_at: new Date().toISOString() }).eq("id", 1);
    await log(db, id, "posted", { feedId, storyId, permalink: link.permalink ?? null });
    return { feedId, storyId };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 500);
    const { data: cur } = await db.from("social_packages").select("ig_feed_id").eq("id", id).single();
    await db.from("social_packages").update({ status: publishedFeedId || cur?.ig_feed_id ? "posted" : "failed", ...(publishedFeedId ? { ig_feed_id: publishedFeedId } : {}), last_error: msg, next_attempt_at: socialRetryAt(p.attempts + 1) }).eq("id", id);
    const n = (s?.consecutive_failures ?? 0) + 1;
    await db.from("social_settings").update({ consecutive_failures: n, ...(instagramAuthError(msg) ? { paused: true } : {}), updated_at: new Date().toISOString() }).eq("id", 1);
    await log(db, id, "failed", { error: msg, consecutive_failures: n, paused: instagramAuthError(msg) });
    throw new Error(msg);
  }
}

/** Returns only the article's own source; composition handles the Instagram crop. */
export function socialImagePath(m: any, _fallbackCover?: string) {
  return socialPhotoSource(m);
}

/** Fully automatic: makes packages for EN news published in the recovery window, sets images from the cover and approves them. */
export async function autoPrepare(db: Admin) {
  const since = new Date(Date.now() - SOCIAL_LOOKBACK_DAYS * 86400_000).toISOString();
  const arts: any[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await db.from("articles").select("id,slug,title,dek,nature,published_at,media_assets!articles_featured_image_id_fkey(id,storage_path,original_path,variants,width,height,rights_status,processing_status,rights_internal_notes),article_topics(topics(name_en))")
      .in("state", ["published", "corrected"]).eq("article_language", "en").gte("published_at", since)
      .order("published_at", { ascending: false }).order("id").range(offset, offset + 99);
    if (page.error) throw new Error(`Article selection: ${page.error.message}`);
    arts.push(...(page.data ?? []));
    if ((page.data ?? []).length < 100) break;
  }
  if (!arts?.length) return { prepared: 0 };
  const { data: approver, error: approverError } = await db.from("profiles").select("id").eq("role", "admin").eq("active", true).order("created_at").limit(1).maybeSingle();
  if (approverError || !approver) throw new Error(approverError?.message ?? "No active admin profile for the approval record");
  const have: any[] = [];
  for (let offset = 0; offset < arts.length; offset += 100) {
    const packages = await db.from("social_packages").select("id,article_id,status,feed_path,story_path,ig_feed_id")
      .in("article_id", arts.slice(offset, offset + 100).map((article: any) => article.id));
    if (packages.error) throw new Error(`Package selection: ${packages.error.message}`);
    have.push(...(packages.data ?? []));
  }
  const recentFailures = await db.from("social_post_log").select("detail,created_at").eq("action", "prepare_failed")
    .gte("created_at", new Date(Date.now()-3600_000).toISOString()).order("created_at",{ascending:false}).limit(1000);
  if(recentFailures.error) throw new Error(recentFailures.error.message);
  const cooling = new Set((recentFailures.data??[]).map((event:any)=>event.detail?.article_id).filter(Boolean));
  const { buildCaption, SITE } = await import("./caption");
  let prepared = 0; let inspected = 0; const failures: string[] = [];
  for (const a of arts as any[]) {
    if (prepared >= 3) break;
    try {
      let pk = (have ?? []).find((x: any) => x.article_id === a.id);
      if (pk?.ig_feed_id || ["posted", "posting"].includes(pk?.status) || cooling.has(a.id)) continue;
      if(inspected++ >= 25) break;
      const img = socialPhotoSource(a.media_assets);
      if (!pk) {
        const url = `${SITE}${(await import("../public/i18n")).path("en", a.nature === "partner" ? "partner" : "news", a.slug)}`;
        const topics = (a.article_topics ?? []).map((t: any) => t.topics?.name_en).filter(Boolean);
        const r = await db.from("social_packages").insert({ article_id: a.id, public_url: url, ...buildCaption({ lang: "en", title: a.title, dek: a.dek, url, topics }) }).select("id,article_id,status,feed_path,story_path,ig_feed_id").single();
        if (r.error) throw new Error(r.error.message); pk = r.data;
      }
      if (pk.ig_feed_id || pk.status === "posted" || pk.status === "posting") continue;
      const plain = !pk.feed_path || !pk.story_path || !pk.feed_path.includes("/photo-v2/") || !pk.story_path.includes("/photo-v2/"); // no designed images yet
      if (pk.status === "failed" && !plain) continue;
      if (pk.status === "approved" && plain) {
        const { composeSocialImages } = await import("./compose.server");
        const d = await composeSocialImages(db, pk.id, img, a.title, SITE);
        if (!d) throw new Error("Post/Story image composition failed");
        const saved = await db.from("social_packages").update(d).eq("id", pk.id);
        if (saved.error) throw new Error(saved.error.message);
        await log(db, pk.id, "designed", d); prepared++;
        continue;
      }
      if (!["needs_images", "ready", "failed"].includes(pk.status)) continue;
      let paths: object = pk.feed_path && !plain ? {} : { feed_path: img, story_path: img };
      if (plain) {
        const { composeSocialImages } = await import("./compose.server");
        const d = await composeSocialImages(db, pk.id, img, a.title, SITE);
        if (!d) throw new Error("Post/Story image composition failed");
        paths = d;
      }
      const u = await db.from("social_packages").update({ ...paths, status: "approved", approved_by: approver.id, approved_at: new Date().toISOString(), last_error: null }).eq("id", pk.id).eq("status", pk.status);
      if (u.error) throw new Error(u.error.message);
      prepared++; await log(db, pk.id, "auto_approved", { image: (paths as any).feed_path ?? pk.feed_path });
    } catch (e) {
      const error = (e as Error).message.slice(0, 500); failures.push(error);
      const stale = (have ?? []).find((p: any) => p.article_id === a.id);
      if (stale && ["approved", "failed"].includes(stale.status) && !stale.ig_feed_id) {
        await db.from("social_packages").update({ status: "ready", last_error: error }).eq("id", stale.id).eq("status", stale.status);
      }
      await log(db, null, "prepare_failed", { article_id: a.id, error });
    }
  }
  return { prepared, failures };
}

export async function socialTick(db: Admin) {
  await log(db, null, "tick_started", { at: new Date().toISOString() });
  let preparation: unknown;
  // Preparing news is independent of whether publishing is paused or disconnected.
  try { preparation = await autoPrepare(db); }
  catch (e) {
    preparation = { error: (e as Error).message };
    await log(db, null, "prepare_failed", preparation as object);
  }
  const { data: s, error: settingsError } = await db.from("social_settings").select("*").eq("id", 1).single();
  if (settingsError) return { preparation, error: settingsError.message };
  if (!s?.auto_post) return { preparation, skipped: "automatic posting is off" };
  if (s.paused) {
    if (!s.consecutive_failures) return { preparation, skipped: "paused after errors" };
    const latest = await db.from("social_post_log").select("created_at").eq("action", "failed").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (latest.error || !latest.data || Date.now() - Date.parse(latest.data.created_at) < 3600_000)
      return { preparation, skipped: "paused after errors" };
    const connection = await connectionStatus(db);
    if (!connection.connected) return { preparation, skipped: "Instagram connection requires attention", error: connection.error };
    const resumed = await db.from("social_settings").update({ paused: false, consecutive_failures: 0 }).eq("id", 1);
    if (resumed.error) return { preparation, error: resumed.error.message };
    await log(db, null, "auto_resumed", { reason: "Cooldown elapsed and Instagram connection verified" });
  }
  try { await instagramCredentials(db); }
  catch (e) { return { preparation, skipped: (e as Error).message }; }
  const recovered = await db.rpc("social_recover_stale_posts");
  if (recovered.error) return { preparation, error: "Could not recover interrupted Instagram attempts" };
  const { data, error } = await db.from("social_packages").select("id,attempts,updated_at,next_attempt_at,articles!inner(state,published_at)")
    .in("status", ["approved", "failed"]).is("ig_feed_id", null).not("approved_by", "is", null)
    .in("articles.state", ["published", "corrected"])
    .or(`next_attempt_at.lte.${new Date().toISOString()},and(next_attempt_at.is.null,attempts.lt.3),and(next_attempt_at.is.null,updated_at.lte.${new Date(Date.now() - 86400_000).toISOString()})`)
    .gte("articles.published_at", new Date(Date.now() - SOCIAL_LOOKBACK_DAYS * 86400_000).toISOString())
    .order("published_at", { referencedTable: "articles", ascending: false }).limit(100);
  if (error) { await log(db, null, "queue_failed", { error: error.message }); return { preparation, error: error.message }; }
  const next = (data ?? []).filter((pkg: any) => socialRetryDue(pkg)).sort((a: any, b: any) => String(b.articles?.published_at).localeCompare(String(a.articles?.published_at)))[0];
  if (!next) return { preparation, skipped: "nothing approved or retryable" };
  try { return { preparation, posted: await postPackage(db, next.id) }; }
  catch (e) {
    const error = (e as Error).message;
    await db.from("social_packages").update({ next_attempt_at: socialRetryAt((next.attempts ?? 0) + 1), last_error: error.slice(0, 500) }).eq("id", next.id).in("status", ["approved", "failed"]);
    await log(db, next.id, "tick_failed", { error });
    return { preparation, error };
  }
}
