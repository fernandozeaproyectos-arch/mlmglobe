import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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

const SYSTEM = `You are an editor at MLM Globe, a direct-selling trade publication. Write an ORIGINAL news draft using ONLY the source material given.
Hard rules: never invent quotations, statements, statistics, names, job titles, dates, events or facts. Never claim verification happened. Attribute claims to the source ("according to ..."). If information is missing, leave it out and list it under "open_questions". No speculation presented as fact. Do not copy the source headline.
Reply with a single JSON object only: {"title":string,"dek":string,"body_paragraphs":string[],"seo_title":string,"seo_description":string,"open_questions":string[]}. Title under 110 chars, SEO title under 60, SEO description under 155, 3–7 paragraphs.`;

async function streamDraft(prompt: string) {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) throw new Error("AI is not configured for this project.");
  const r = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Lovable-API-Key": key, Authorization: `Bearer ${key}`, "X-Lovable-AIG-SDK": "fetch" },
    body: JSON.stringify({ model: "openai/gpt-6-astra", stream: true, store: false, reasoning: { effort: "low" }, instructions: SYSTEM, input: prompt }),
  });
  if (!r.ok || !r.body) {
    const t = await r.text().catch(() => "");
    let m = t.slice(0, 300); try { m = JSON.parse(t).error?.message ?? JSON.parse(t).message ?? m; } catch { /* keep text */ }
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
        try { const ev = JSON.parse(p); if (ev.type === "response.output_text.delta") out += ev.delta; if (ev.type === "response.refusal.delta" || ev.type === "error") throw new Error(ev.message ?? "The AI declined this request."); } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
      }
    }
  }
  const j = out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1);
  if (!j) throw new Error("The AI returned no draft.");
  return JSON.parse(j) as { title: string; dek: string; body_paragraphs: string[]; seo_title: string; seo_description: string; open_questions: string[] };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Manual "Generate draft". Creates a DRAFT article only; publication stays behind the existing human workflow and DB guards. */
export const generateDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ signalId: z.string().uuid(), authorId: z.string().uuid(), language: z.enum(["en", "es"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const role = await roleOf(sb as never, context.userId);
    if (!role || !["admin", "editor", "author"].includes(role)) throw new Error("Your role cannot generate drafts.");
    const { data: s, error } = await sb.from("watch_signals").select("id,headline,url,summary,source_excerpt,status,article_id,entity_suggestions,watchlist_items(label,tier)").eq("id", data.signalId).maybeSingle();
    if (error || !s) throw new Error(error?.message ?? "Signal not found or not visible to you.");
    if (s.article_id || s.status === "converted") throw new Error("This signal already has an article.");
    if (!["new", "triaged"].includes(s.status)) throw new Error("Only open signals can be drafted.");
    const w = s.watchlist_items as unknown as { label: string; tier: string } | null;
    if (w?.tier === "tier_e") throw new Error("Tier E sources are leads only and cannot back a draft.");
    const material = `Language: ${data.language === "es" ? "Spanish" : "English"}\nSource publication: ${w?.label}\nSource URL: ${s.url}\nSource headline: ${s.headline}\nSource text:\n${(s.source_excerpt ?? s.summary ?? "").slice(0, 6000)}`;
    const d = await streamDraft(material);
    const body = d.body_paragraphs.map((p) => `<p>${esc(p)}</p>`).join("") + (d.open_questions?.length ? `<h2>${data.language === "es" ? "Pendiente de verificar" : "To verify before publication"}</h2><ul>${d.open_questions.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>` : "");
    const slug = `${d.title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90)}-${Math.random().toString(36).slice(2, 7)}`;
    const { data: art, error: ae } = await sb.from("articles").insert({ article_language: data.language, title: d.title.slice(0, 200), dek: d.dek?.slice(0, 400) || null, body_html: body, slug, format: "news", nature: "editorial", state: "draft", author_id: data.authorId } as never).select("id").single();
    if (ae || !art) throw new Error(ae?.message ?? "Could not create the draft.");
    const { error: ce } = await sb.rpc("convert_signal_to_article", { p_signal_id: s.id, p_article_id: art.id });
    await sb.from("watch_signals").update({ draft_generated_at: new Date().toISOString() } as never).eq("id", s.id);
    return { articleId: art.id as string, seo: { title: d.seo_title, description: d.seo_description }, attachWarning: ce?.message ?? null };
  });
