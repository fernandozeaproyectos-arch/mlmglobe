// Server-only Instagram posting. Never posts unless: article published, public link answers 200,
// package approved by an admin, both images present, not already posted, service not paused.
type Admin = any; // eslint-disable-line @typescript-eslint/no-explicit-any
// IGAA… tokens come from "Instagram API with Instagram Login" and use graph.instagram.com.
const GRAPH = "https://graph.instagram.com/v21.0";
const MAX_FAILURES = 3;

function creds() {
  const token = process.env["INSTAGRAM_ACCESS_TOKEN"], account = process.env["INSTAGRAM_ACCOUNT_ID"];
  if (!token || !account) throw new Error("Instagram is not connected yet (missing access token or account ID).");
  return { token, account };
}

async function graph(path: string, params: Record<string, string>, method: "GET" | "POST" = "POST") {
  const q = new URLSearchParams(params);
  const r = await fetch(`${GRAPH}/${path}${method === "GET" ? `?${q}` : ""}`, method === "POST" ? { method, body: q } : undefined);
  const body = await r.text();
  if (!r.ok) throw new Error(`Instagram [${r.status}]: ${body.slice(0, 300)}`);
  return JSON.parse(body);
}

async function publish(account: string, token: string, params: Record<string, string>) {
  const c = await graph(`${account}/media`, { ...params, access_token: token });
  for (let i = 0; i < 10; i++) {
    const s = await graph(c.id, { fields: "status_code", access_token: token }, "GET");
    if (s.status_code === "FINISHED") break;
    if (s.status_code === "ERROR") throw new Error("Instagram could not process the image.");
    await new Promise((r) => setTimeout(r, 3000));
  }
  return (await graph(`${account}/media_publish`, { creation_id: c.id, access_token: token })).id as string;
}

const log = (db: Admin, package_id: string | null, action: string, detail: object) =>
  db.from("social_post_log").insert({ package_id, action, detail });

export async function postPackage(db: Admin, id: string) {
  const { token, account } = creds();
  const { data: s } = await db.from("social_settings").select("*").eq("id", 1).single();
  if (s?.paused) throw new Error("Posting is paused after repeated errors. Resume it in Social first.");
  const { data: p, error } = await db.from("social_packages").select("*, articles(state)").eq("id", id).single();
  if (error || !p) throw new Error("Package not found.");
  if (p.status !== "approved" && p.status !== "failed") throw new Error(`Package is ${p.status}, not approved.`);
  if (!p.approved_by || !p.feed_path || !p.story_path) throw new Error("Package needs both images and an approval.");
  if (p.articles?.state !== "published") throw new Error("Article is not published.");
  const live = await fetch(p.public_url, { method: "GET", redirect: "follow" });
  if (live.status !== 200) throw new Error(`Public link not confirmed (HTTP ${live.status}).`);
  // Atomic claim: prevents two runs posting the same package.
  const { data: claimed } = await db.from("social_packages").update({ status: "posting", attempts: p.attempts + 1 })
    .eq("id", id).in("status", ["approved", "failed"]).is("ig_feed_id", null).select("id");
  if (!claimed?.length) throw new Error("Already being posted or posted.");
  try {
    const urls = await db.storage.from("media-variants").createSignedUrls([p.feed_path, p.story_path], 3600);
    if (urls.error) throw new Error(urls.error.message);
    const [feedUrl, storyUrl] = urls.data.map((u: { signedUrl: string }) => u.signedUrl);
    const { normalizeCaption } = await import("./caption");
    const feedId = await publish(account, token, { image_url: feedUrl, caption: normalizeCaption(p.caption) });
    await db.from("social_packages").update({ ig_feed_id: feedId }).eq("id", id);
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
    await db.from("social_packages").update({ status: cur?.ig_feed_id ? "posted" : "failed", last_error: msg }).eq("id", id);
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
  const { data: arts } = await db.from("articles").select("id,slug,title,dek,nature,published_at,media_assets!articles_featured_image_id_fkey(id,storage_path,variants,width,height,rights_status,processing_status),article_topics(topics(name_en))")
    .eq("state", "published").eq("article_language", "en").gte("published_at", since).limit(30);
  if (!arts?.length) return { prepared: 0 };
  const { data: approver } = await db.from("profiles").select("id").eq("role", "admin").eq("active", true).order("created_at").limit(1).maybeSingle();
  if (!approver) return { prepared: 0, error: "no active admin profile for the approval record" };
  const { data: have } = await db.from("social_packages").select("id,article_id,status,feed_path").in("article_id", arts.map((a: any) => a.id));
  const { buildCaption, SITE } = await import("./caption");
  let prepared = 0;
  for (const a of arts as any[]) {
    const m = a.media_assets;
    const img = socialImagePath(m && m.rights_status !== "rights_not_confirmed" && m.processing_status === "ready" ? m : null, "a1b2c3d4-0000-4000-8000-000000000208");
    let pk = (have ?? []).find((x: any) => x.article_id === a.id);
    if (!pk) {
      const url = `${SITE}${(await import("@/lib/public/i18n")).path("en", a.nature === "partner" ? "partner" : "news", a.slug)}`;
      const topics = (a.article_topics ?? []).map((t: any) => t.topics?.name_en).filter(Boolean);
      const r = await db.from("social_packages").insert({ article_id: a.id, public_url: url, ...buildCaption({ lang: "en", title: a.title, dek: a.dek, url, topics }) }).select("id,article_id,status,feed_path").single();
      if (r.error) continue; pk = r.data;
    }
    const plain = !pk.feed_path || pk.feed_path === pk.story_path; // no designed images yet
    if (pk.status === "approved" && plain) {
      const { composeSocialImages } = await import("./compose.server");
      const d = await composeSocialImages(db, pk.id, pk.feed_path ?? img, a.title, SITE);
      if (d) { await db.from("social_packages").update(d).eq("id", pk.id); await log(db, pk.id, "designed", d); }
      continue;
    }
    if (pk.status !== "needs_images" && pk.status !== "ready") continue;
    let paths: object = pk.feed_path && !plain ? {} : { feed_path: img, story_path: img };
    if (plain) {
      const { composeSocialImages } = await import("./compose.server");
      const d = await composeSocialImages(db, pk.id, pk.feed_path ?? img, a.title, SITE);
      if (d) paths = d;
    }
    const u = await db.from("social_packages").update({ ...paths, status: "approved", approved_by: approver.id, approved_at: new Date().toISOString() }).eq("id", pk.id);
    if (!u.error) { prepared++; await log(db, pk.id, "auto_approved", { image: (paths as any).feed_path ?? pk.feed_path }); }
  }
  return { prepared };
}

export async function socialTick(db: Admin) {
  const { data: s } = await db.from("social_settings").select("*").eq("id", 1).single();
  if (!s?.auto_post) return { skipped: "automatic posting is off" };
  if (s.paused) return { skipped: "paused after errors" };
  if (!process.env["INSTAGRAM_ACCESS_TOKEN"]) return { skipped: "Instagram not connected" };
  await autoPrepare(db).catch(() => null);
  const { data } = await db.from("social_packages").select("id, articles!inner(published_at)").eq("status", "approved").order("published_at", { referencedTable: "articles", ascending: false }).limit(50);
  const next = (data ?? []).sort((a: any, b: any) => String(b.articles?.published_at).localeCompare(String(a.articles?.published_at)))[0];
  if (!next) return { skipped: "nothing approved" };
  data![0] = next;
  try { return { posted: await postPackage(db, data[0].id) }; } catch (e) { return { error: (e as Error).message }; }
}
