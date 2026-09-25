import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SYSTEM_PROMPT, buildPrompt, draftHtml, groundDraft, parseDraftJson } from "./grounding";

async function roleOf(sb: { from: (t: "profiles") => any }, uid: string) {
  const { data } = await sb.from("profiles").select("role,active").eq("id", uid).maybeSingle();
  return data?.active ? (data.role as string | null) : null;
}

/** Editor/admin "Run now" for one source (or the next due batch). */
export const runMonitorNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ itemId: z.string().uuid().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const role = await roleOf(context.supabase as never, context.userId);
    if (role !== "admin" && role !== "editor") throw new Error("Only editors and admins can start monitoring runs.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { tick } = await import("./monitor.server");
    return JSON.parse(JSON.stringify(await tick(supabaseAdmin, data.itemId)));
  });

/** Clears the 3-failure pause after a human has checked the source. */
export const resetSourceFailures = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ itemId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const role = await roleOf(context.supabase as never, context.userId);
    if (role !== "admin" && role !== "editor") throw new Error("Only editors and admins can reset a source.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("watchlist_items").update({ consecutive_failures: 0 } as never).eq("id", data.itemId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

async function streamDraft(prompt: string) {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) throw new Error("AI is not configured for this project.");
  const r = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Lovable-API-Key": key, Authorization: `Bearer ${key}`, "X-Lovable-AIG-SDK": "fetch" },
    body: JSON.stringify({ model: "openai/gpt-6-astra", stream: true, store: false, reasoning: { effort: "low" }, instructions: SYSTEM_PROMPT, input: prompt }),
  });
  if (!r.ok || !r.body) {
    const t = await r.text().catch(() => "");
    let m = t.slice(0, 300); try { const j = JSON.parse(t); m = j.error?.message ?? j.message ?? m; } catch { /* keep text */ }
    if (r.status === 402) throw new Error(`AI credits exhausted: ${m}`);
    if (r.status === 429) throw new Error("AI is rate limited. Try again in a minute.");
    throw new Error(`AI request failed (${r.status}): ${m}`);
  }
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = ""; let out = "";
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf("\n\n")) >= 0) {
      const frame = buf.slice(0, i); buf = buf.slice(i + 2);
      for (const line of frame.split("\n")) if (line.startsWith("data:")) {
        const p = line.slice(5).trim(); if (!p || p === "[DONE]") continue;
        let ev: { type?: string; delta?: string; message?: string };
        try { ev = JSON.parse(p); } catch { continue; }
        if (ev.type === "response.output_text.delta") out += ev.delta ?? "";
        if (ev.type === "response.refusal.delta" || ev.type === "error") throw new Error(ev.message ?? "The AI declined this request.");
      }
    }
  }
  return parseDraftJson(out);
}

/** Manual "Generate draft". Creates a DRAFT only (atomic with source attachment); publication stays behind the human workflow. */
export const generateDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ signalId: z.string().uuid(), authorId: z.string().uuid(), language: z.enum(["en", "es"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const role = await roleOf(sb as never, context.userId);
    if (!role || !["admin", "editor", "reviewer"].includes(role)) throw new Error("Only editors, reviewers and admins can generate drafts.");
    const { data: s, error } = await sb.from("watch_signals").select("id,headline,url,summary,source_excerpt,status,article_id,watchlist_items(label,tier)").eq("id", data.signalId).maybeSingle();
    if (error || !s) throw new Error(error?.message ?? "Signal not found or not visible to you.");
    if (s.article_id || s.status === "converted") throw new Error("This signal already has an article.");
    if (!["new", "triaged"].includes(s.status)) throw new Error("Only open signals can be drafted.");
    const w = s.watchlist_items as unknown as { label: string; tier: string } | null;
    if (w?.tier === "tier_e") throw new Error("Tier E sources are leads only and cannot back a draft.");
    const source = (s.source_excerpt ?? s.summary ?? "").trim();
    if (source.length < 80) throw new Error("Not enough saved source text to write a grounded draft.");
    const g = groundDraft(await streamDraft(buildPrompt({ language: data.language, publication: w?.label ?? "", url: s.url ?? "", headline: s.headline, text: source })), `${s.headline} ${source} ${w?.label ?? ""}`);
    const slug = `${g.title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90)}-${Math.random().toString(36).slice(2, 7)}`;
    const { data: id, error: e } = await sb.rpc("engine_create_draft" as never, {
      p_signal: s.id, p_author: data.authorId, p_language: data.language, p_title: g.title.slice(0, 200), p_dek: g.dek.slice(0, 400) || null,
      p_body: draftHtml(g, data.language), p_slug: slug, p_seo_title: g.seo_title, p_seo_description: g.seo_description,
    } as never);
    if (e || !id) throw new Error((e as { message?: string } | null)?.message ?? "Could not create the draft.");
    return { articleId: id as unknown as string, removedParagraphs: g.removed, toVerify: g.open_questions.length };
  });
