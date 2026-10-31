import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Guard } from "@/components/admin/access";
import { Empty, ErrorState, Loading } from "@/components/admin/states";
import { dbMessage, must } from "@/lib/articles";
import { previewUrl } from "@/lib/media-upload";
import { makeSocialImages } from "@/lib/social/images";
import { generateSocialPackages, instagramStatus, postSocialPackage } from "@/lib/social/social.functions";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const Route = createFileRoute("/admin/social")({
  component: () => <Guard section="social" title="Social (Instagram)">{(_r, uid) => <Social uid={uid} />}</Guard>,
});

function Thumb({ p }: { p: string | null }) {
  const q = useQuery({ queryKey: ["sig", p], queryFn: () => previewUrl(p!), enabled: !!p });
  return q.data ? <img src={q.data} alt="" className="h-40 rounded border object-cover" /> : null;
}

function Social({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const gen = useServerFn(generateSocialPackages);
  const post = useServerFn(postSocialPackage);
  const status = useServerFn(instagramStatus);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const conn = useQuery({ queryKey: ["ig-status"], queryFn: () => status() });
  const settings = useQuery({ queryKey: ["social-settings"], queryFn: () => must(supabase.from("social_settings" as never).select("*").eq("id", 1).single()) as Promise<any> });
  const pk = useQuery({
    queryKey: ["social-packages"],
    queryFn: () => must(supabase.from("social_packages" as never).select("*, articles(title,article_language,featured_image_id,media_assets!articles_featured_image_id_fkey(variants))").order("created_at", { ascending: false }).limit(100)) as Promise<any[]>,
  });
  const logs = useQuery({ queryKey: ["social-log"], queryFn: () => must(supabase.from("social_post_log" as never).select("id,action,detail,created_at").order("created_at", { ascending: false }).limit(15)) as Promise<any[]> });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["social-log"] }); qc.invalidateQueries({ queryKey: ["social-packages"] }); qc.invalidateQueries({ queryKey: ["social-settings"] }); };
  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key); setMsg(null);
    try { await fn(); setMsg(ok); } catch (e) { setMsg(dbMessage(e)); }
    setBusy(null); refresh();
  };
  const upd = (id: string, row: object) => must(supabase.from("social_packages" as never).update(row as never).eq("id", id));
  const s = settings.data;

  return (
    <div>
      <p className="mb-2 text-sm">Instagram: <strong>{conn.isLoading ? "checking connection…" : conn.data?.connected ? "verified with Instagram" : "connection could not be verified"}</strong></p>
      {conn.data?.error && <p role="alert" className="mb-3 text-sm text-destructive">{conn.data.error}</p>}
      {s && (
        <div className="mb-4 flex flex-wrap gap-3 text-sm">
          <label><input type="checkbox" checked={s.auto_post} onChange={(e) => run("set", () => must(supabase.from("social_settings" as never).update({ auto_post: e.target.checked } as never).eq("id", 1)), "Saved.")} /> Post approved packages automatically</label>
          {s.paused && <button className="rounded border px-2" onClick={() => run("set", () => must(supabase.from("social_settings" as never).update({ paused: false, consecutive_failures: 0 } as never).eq("id", 1)), "Resumed.")}>Paused after {s.consecutive_failures} errors — resume</button>}
        </div>
      )}
      <button disabled={!!busy} className="mb-4 rounded border bg-primary px-3 py-1.5 text-primary-foreground" onClick={() => run("gen", async () => { const r = await gen(); setMsg(`Created ${r.created}; skipped (photo not ready/rights not confirmed): ${r.skipped.length}`); }, "")}>Create packages for published articles</button>
      <button disabled={!!busy || !pk.data} className="mb-4 ml-2 rounded border px-3 py-1.5" onClick={() => run("all", async () => {
        const todo = (pk.data ?? []).filter((p) => p.articles?.article_language === "en" && (p.status === "needs_images" || p.status === "ready"));
        let ok = 0; const bad: string[] = [];
        for (const p of todo) {
          try {
            const photo = p.articles?.media_assets?.variants?.article?.path as string | undefined;
            if (!photo) throw new Error("no photo");
            const r = p.status === "ready" && p.feed_path ? {} : await makeSocialImages(p.id, photo, p.articles.title);
            await upd(p.id, { ...r, status: "ready" });
            await upd(p.id, { status: "approved", approved_by: uid, approved_at: new Date().toISOString() });
            ok++;
          } catch { bad.push(p.articles?.title ?? p.id); }
        }
        setMsg(`Prepared and approved ${ok} English stories for the schedule.${bad.length ? ` Skipped: ${bad.join("; ")}` : ""}`);
      }, "")}>Prepare all (English) for the schedule</button>
      <p className="mb-3 text-xs text-muted-foreground">Schedule: 08:00, 12:30 and 19:30 Mexico City time, newest story first, one per time. Runs only when "Post approved packages automatically" is on.</p>
      <details className="mb-4 text-sm"><summary>Recent Instagram activity and errors</summary>
        {logs.error ? <ErrorState error={logs.error} /> : <ul>{(logs.data ?? []).map((entry) => <li key={entry.id}>{new Date(entry.created_at).toLocaleString()} · {entry.action}{entry.detail?.error ? ` · ${entry.detail.error}` : ""}</li>)}</ul>}
      </details>
      {msg && <p role="status" className="mb-3 text-sm">{msg}</p>}
      {pk.isLoading ? <Loading /> : pk.error ? <ErrorState error={pk.error} /> : !pk.data?.length ? <Empty>No packages yet.</Empty> : (
        <ul className="space-y-4">
          {pk.data.map((p) => {
            const photo = p.articles?.media_assets?.variants?.article?.path as string | undefined;
            return (
              <li key={p.id} className="rounded border p-3 text-sm">
                <p className="font-semibold">{p.articles?.title} <span className="text-muted-foreground">({p.articles?.article_language}) · {p.status}</span></p>
                <pre className="my-2 whitespace-pre-wrap text-xs">{p.caption}</pre>
                <div className="flex gap-2"><Thumb p={p.feed_path} /><Thumb p={p.story_path} /></div>
                {p.last_error && <p className="text-destructive">{p.last_error}</p>}
                {p.ig_permalink && <a className="underline" href={p.ig_permalink} target="_blank" rel="noreferrer">View on Instagram</a>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {p.status !== "posted" && p.status !== "posting" && photo && (
                    <button disabled={!!busy} className="rounded border px-2" onClick={() => run(p.id, async () => { const r = await makeSocialImages(p.id, photo, p.articles.title); await upd(p.id, { ...r, status: "ready", approved_by: null, approved_at: null }); }, "Images made.")}>{p.feed_path ? "Remake images" : "Make post + Story images"}</button>
                  )}
                  {p.status === "ready" && <button disabled={!!busy} className="rounded border px-2" onClick={() => run(p.id, () => upd(p.id, { status: "approved", approved_by: uid, approved_at: new Date().toISOString() }), "Approved.")}>Approve</button>}
                  {p.status === "approved" && <button disabled={!!busy} className="rounded border px-2" onClick={() => run(p.id, () => upd(p.id, { status: "ready", approved_by: null, approved_at: null }), "Approval removed.")}>Remove approval</button>}
                  {(p.status === "needs_images" || p.status === "ready") && photo && <button disabled={!!busy || !conn.data?.connected} className="rounded border bg-primary px-2 text-primary-foreground" onClick={() => run(p.id, async () => { const r = p.feed_path ? {} : await makeSocialImages(p.id, photo, p.articles.title); await upd(p.id, { ...r, status: "ready" }); await upd(p.id, { status: "approved", approved_by: uid, approved_at: new Date().toISOString() }); await post({ data: { id: p.id } }); }, "Posted to Instagram.")}>Make images, approve and post now</button>}
                  {(p.status === "approved" || p.status === "failed") && p.approved_by && <button disabled={!!busy || !conn.data?.connected} className="rounded border bg-primary px-2 text-primary-foreground" onClick={() => run(p.id, () => post({ data: { id: p.id } }), "Posted to Instagram.")}>Post now</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
