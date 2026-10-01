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
    const feedId = await publish(account, token, { image_url: feedUrl, caption: p.caption });
    await db.from("social_packages").update({ ig_feed_id: feedId }).eq("id", id);
    let storyId: string | null = null;
    try { storyId = await publish(account, token, { image_url: storyUrl, media_type: "STORIES" }); }
    catch (e) { await log(db, id, "story_failed", { error: (e as Error).message }); }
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
export async function socialTick(db: Admin) {
  const { data: s } = await db.from("social_settings").select("*").eq("id", 1).single();
  if (!s?.auto_post) return { skipped: "automatic posting is off" };
  if (s.paused) return { skipped: "paused after errors" };
  if (!process.env["INSTAGRAM_ACCESS_TOKEN"]) return { skipped: "Instagram not connected" };
  const { data } = await db.from("social_packages").select("id, articles!inner(published_at)").eq("status", "approved").order("published_at", { referencedTable: "articles", ascending: false }).limit(50);
  const next = (data ?? []).sort((a: any, b: any) => String(b.articles?.published_at).localeCompare(String(a.articles?.published_at)))[0];
  if (!next) return { skipped: "nothing approved" };
  data![0] = next;
  try { return { posted: await postPackage(db, data[0].id) }; } catch (e) { return { error: (e as Error).message }; }
}
