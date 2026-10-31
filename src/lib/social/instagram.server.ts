// Server-only Instagram posting. Never posts unless: article published, public link answers 200,
// package approved by an admin, both images present, not already posted, service not paused.
type Admin = any; // eslint-disable-line @typescript-eslint/no-explicit-any
// IGAA… tokens come from "Instagram API with Instagram Login" and use graph.instagram.com.
const GRAPH = "https://graph.instagram.com/v21.0";
const MAX_FAILURES = 3;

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

async function publish(account: string, token: string, params: Record<string, string>) {
  const c = await graph(`${account}/media`, { ...params, access_token: token });
  let finished = false;
  for (let i = 0; i < 10; i++) {
    const s = await graph(c.id, { fields: "status_code", access_token: token }, "GET");
    if (s.status_code === "FINISHED") { finished = true; break; }
    if (["ERROR", "EXPIRED"].includes(s.status_code)) throw new Error("Instagram could not process the image.");
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (!finished) throw new Error("Instagram container is not ready after polling; publication was not attempted.");
  return (await graph(`${account}/media_publish`, { creation_id: c.id, access_token: token })).id as string;
}

const log = (db: Admin, package_id: string | null, action: string, detail: object) =>
  db.from("social_post_log").insert({ package_id, action, detail });

export async function postPackage(db: Admin, id: string) {
  const { token, account } = await instagramCredentials(db);
  const { data: s } = await db.from("social_settings").select("*").eq("id", 1).single();
  if (s?.paused) throw new Error("Posting is paused after repeated errors. Resume it in Social first.");
  const { data: p, error } = await db.from("social_packages").select("*, articles(state)").eq("id", id).single();
  if (error || !p) throw new Error("Package not found.");
  if (p.status !== "approved" && p.status !== "failed") throw new Error(`Package is ${p.status}, not approved.`);
  if (!p.approved_by || !p.feed_path || !p.story_path) throw new Error("Package needs both images and an approval.");
  if (p.articles?.state !== "published") throw new Error("Article is not published.");
  const live = await fetch(p.public_url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(15000) });
  if (live.status !== 200) throw new Error(`Public link not confirmed (HTTP ${live.status}).`);
  // Atomic claim: prevents two runs posting the same package.
  const { data: claimed } = await db.from("social_packages").update({ status: "posting", attempts: p.attempts + 1 })
    .eq("id", id).in("status", ["approved", "failed"]).is("ig_feed_id", null).select("id");
  if (!claimed?.length) throw new Error("Already being posted or posted.");
  let publishedFeedId: string | null = null;
  try {
    const urls = await db.storage.from("media-variants").createSignedUrls([p.feed_path, p.story_path], 3600);
    if (urls.error) throw new Error(urls.error.message);
    if (urls.data?.length !== 2 || urls.data.some((u: any) => u.error || !u.signedUrl)) throw new Error("Feed/Story image signing failed; check stored image paths");
    const [feedUrl, storyUrl] = urls.data.map((u: { signedUrl: string }) => u.signedUrl);
    const { normalizeCaption } = await import("./caption");
    const feedId = await publish(account, token, { image_url: feedUrl, caption: normalizeCaption(p.caption) });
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
    await db.from("social_packages").update({ status: publishedFeedId || cur?.ig_feed_id ? "posted" : "failed", ...(publishedFeedId ? { ig_feed_id: publishedFeedId } : {}), last_error: msg }).eq("id", id);
    const n = (s?.consecutive_failures ?? 0) + 1;
    await db.from("social_settings").update({ consecutive_failures: n, paused: n >= MAX_FAILURES, updated_at: new Date().toISOString() }).eq("id", 1);
    await log(db, id, "failed", { error: msg, consecutive_failures: n, paused: n >= MAX_FAILURES });
    throw new Error(msg);
  }
}

/** Scheduled run: posts at most one approved package per run, only when automatic posting is on. */
/** JPEG to post for a media row: its own .jpg variant if Instagram's 4:5–1.91:1 range fits, else the JPEG copy of a category cover. */
export function socialImagePath(m: { id: string; storage_path?: string; variants?: any; width?: number; height?: number } | null, fallbackCover: string) {
  const p: string = m?.variants?.social?.path ?? m?.storage_path ?? "";
  const w = Number(m?.variants?.social?.width ?? m?.width), h = Number(m?.variants?.social?.height ?? m?.height);
  if (/\.jpe?g$/i.test(p) && w > 0 && h > 0 && w / h >= 0.8 && w / h <= 1.91) return p;
  return `social/${/^a1b2c3d4-0000-4000-8000-0000000002\d\d$/.test(m?.id ?? "") ? m!.id : fallbackCover}.jpg`;
}

/** Fully automatic: makes packages for EN news published in the last 3 days, sets images from the cover and approves them. */
export async function autoPrepare(db: Admin) {
  const since = new Date(Date.now() - 3 * 86400_000).toISOString();
  const { data: arts, error: articlesError } = await db.from("articles").select("id,slug,title,dek,nature,published_at,media_assets!articles_featured_image_id_fkey(id,storage_path,original_path,variants,width,height,rights_status,processing_status),article_topics(topics(name_en))")
    .eq("state", "published").eq("article_language", "en").gte("published_at", since).order("published_at", { ascending: false }).limit(30);
  if (articlesError) throw new Error(`Article selection: ${articlesError.message}`);
  if (!arts?.length) return { prepared: 0 };
  const { data: approver, error: approverError } = await db.from("profiles").select("id").eq("role", "admin").eq("active", true).order("created_at").limit(1).maybeSingle();
  if (approverError || !approver) throw new Error(approverError?.message ?? "No active admin profile for the approval record");
  const { data: have, error: packagesError } = await db.from("social_packages").select("id,article_id,status,feed_path,story_path,ig_feed_id").in("article_id", arts.map((a: any) => a.id));
  if (packagesError) throw new Error(`Package selection: ${packagesError.message}`);
  const { buildCaption, SITE } = await import("./caption");
  let prepared = 0; const failures: string[] = [];
  for (const a of arts as any[]) {
    if (prepared >= 3) break;
    try {
      const m = a.media_assets;
      const usable = m && m.rights_status !== "rights_not_confirmed" && m.processing_status === "ready";
      const native = usable ? [m.variants?.social?.path, m.storage_path].find((p: unknown) => typeof p === "string" && /\.(jpe?g|png)$/i.test(p)) : null;
      const original = usable && /\.(jpe?g|png)$/i.test(m.original_path ?? "") ? m.original_path : null;
      const img = native ?? (original ? `original:${original}` : "@neutral");
      let pk = (have ?? []).find((x: any) => x.article_id === a.id);
      if (!pk) {
        const url = `${SITE}${(await import("../public/i18n")).path("en", a.nature === "partner" ? "partner" : "news", a.slug)}`;
        const topics = (a.article_topics ?? []).map((t: any) => t.topics?.name_en).filter(Boolean);
        const r = await db.from("social_packages").insert({ article_id: a.id, public_url: url, ...buildCaption({ lang: "en", title: a.title, dek: a.dek, url, topics }) }).select("id,article_id,status,feed_path,story_path,ig_feed_id").single();
        if (r.error) throw new Error(r.error.message); pk = r.data;
      }
      if (pk.ig_feed_id || pk.status === "posted" || pk.status === "posting") continue;
      const plain = !pk.feed_path || !pk.story_path || pk.feed_path === pk.story_path; // no designed images yet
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
      if (stale?.status === "approved" && (!stale.feed_path || !stale.story_path || stale.feed_path === stale.story_path)) {
        await db.from("social_packages").update({ status: "ready", last_error: error }).eq("id", stale.id).eq("status", "approved");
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
  if (s.paused) return { preparation, skipped: "paused after errors" };
  try { await instagramCredentials(db); }
  catch (e) { return { preparation, skipped: (e as Error).message }; }
  const { data, error } = await db.from("social_packages").select("id, articles!inner(published_at)")
    .in("status", ["approved", "failed"]).is("ig_feed_id", null).not("approved_by", "is", null)
    .lt("attempts", MAX_FAILURES).order("published_at", { referencedTable: "articles", ascending: false }).limit(50);
  if (error) { await log(db, null, "queue_failed", { error: error.message }); return { preparation, error: error.message }; }
  const next = (data ?? []).sort((a: any, b: any) => String(b.articles?.published_at).localeCompare(String(a.articles?.published_at)))[0];
  if (!next) return { preparation, skipped: "nothing approved or retryable" };
  try { return { preparation, posted: await postPackage(db, next.id) }; }
  catch (e) { await log(db, next.id, "tick_failed", { error: (e as Error).message }); return { preparation, error: (e as Error).message }; }
}
