// AI News writer (server only). Called ONLY after every deterministic gate has passed.
// One call per language, at most one retry per call; every call is logged with model, tokens and estimated credits.
import { SYSTEM_PROMPT, parseDraftJson, type Draft } from "./grounding";

export const WRITER_MODEL = "openai/gpt-6-astra";
export const MAX_INPUT_CHARS = 24000; // ≈ 6,000 tokens of source text per story
// Per-token rates observed in this project's own gateway history (estimate only; the billing ledger is authoritative).
const IN_RATE = 0.0000605, OUT_RATE = 0.00017;
export const ANOMALY_CREDITS = 0.3;

export type FactSheet = { what?: string; who?: string; when?: string; where?: string; why?: string; figures?: string[]; next?: string; unconfirmed?: string[] };
export type Usage = { input_tokens: number; output_tokens: number; est_credits: number; anomaly: boolean };

const LANG = { en: "English", es: "international Spanish", pt: "Brazilian Portuguese" } as const;

const STANDARD = `MLM Globe editorial standard: 300–700 words when the evidence allows it (never pad; shorter is fine if facts are limited). Serious, neutral, international, journalistic tone; no promotional, sensational or accusatory language.
Explain what happened, who, when (state the source's real announcement date), where, why it matters for the direct-selling industry, and what comes next ONLY if the evidence says so.
Keep names, titles, companies, figures, currencies, percentages, periods and dates exactly as in the evidence. Attribute statements ("according to the company"). Separate confirmed facts, party statements and editorial context. MLM Globe is the author of the writing, never the primary source of the facts.
Never copy sentences or structure from the source. Never claim income, health or success guarantees.
Title: specific — company or person + concrete event + market/country where relevant. Add quarter, year and main figure only for financial results or when the source itself highlights them; appointments, partnerships, launches and expansions get natural event-based headlines without a quarter. Never generic ("Company announces expansion", "Company reports financial results", "Quarterly results announced").`;

async function call(prompt: string, instructions: string) {
  const key = process.env["LOVABLE_API_KEY"];
  if (!key) throw new Error("AI is not configured for this project.");
  const r = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Lovable-API-Key": key, Authorization: `Bearer ${key}`, "X-Lovable-AIG-SDK": "fetch" },
    body: JSON.stringify({ model: WRITER_MODEL, stream: true, store: false, reasoning: { effort: "low" }, instructions, input: prompt }),
  });
  if (!r.ok || !r.body) {
    const t = await r.text().catch(() => "");
    const e = new Error(`AI request failed (${r.status}): ${t.slice(0, 200)}`) as Error & { status?: number };
    e.status = r.status; throw e;
  }
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = ""; let out = "";
  let usage = { input_tokens: 0, output_tokens: 0 };
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf("\n\n")) >= 0) {
      const frame = buf.slice(0, i); buf = buf.slice(i + 2);
      for (const line of frame.split("\n")) if (line.startsWith("data:")) {
        const p = line.slice(5).trim(); if (!p || p === "[DONE]") continue;
        let ev: { type?: string; delta?: string; message?: string; response?: { usage?: { input_tokens?: number; output_tokens?: number } } };
        try { ev = JSON.parse(p); } catch { continue; }
        if (ev.type === "response.output_text.delta") out += ev.delta ?? "";
        if (ev.type === "response.completed" && ev.response?.usage) usage = { input_tokens: ev.response.usage.input_tokens ?? 0, output_tokens: ev.response.usage.output_tokens ?? 0 };
        if (ev.type === "response.refusal.delta" || ev.type === "error") throw new Error(ev.message ?? "The AI declined this request.");
      }
    }
  }
  const est = usage.input_tokens * IN_RATE + usage.output_tokens * OUT_RATE;
  return { out, usage: { ...usage, est_credits: Math.round(est * 10000) / 10000, anomaly: est > ANOMALY_CREDITS } as Usage };
}

/** One call, at most one retry (never for 402/403: those are terminal). */
async function withRetry<T>(f: () => Promise<T>): Promise<{ value: T; retries: number }> {
  try { return { value: await f(), retries: 0 }; } catch (e) {
    const s = (e as { status?: number }).status;
    if (s === 402 || s === 403 || s === 400) throw e;
    return { value: await f(), retries: 1 };
  }
}

/** Canonical fact sheet + English article from the cleaned source (single call). */
export async function writeEnglish(p: { publication: string; url: string; headline: string; published: string | null; text: string }) {
  const instructions = `${SYSTEM_PROMPT}\n${STANDARD}\nAlso include "fact_sheet": {"what","who","when","where","why","figures":string[],"next","unconfirmed":string[]} built ONLY from the source; the article must follow it.`;
  const prompt = `Language: English\nSource publication: ${p.publication}\nSource URL: ${p.url}\nSource publication date: ${p.published ?? "unknown"}\nSource headline: ${p.headline}\nSource text (the ONLY allowed facts):\n${p.text.slice(0, MAX_INPUT_CHARS)}`;
  const { value, retries } = await withRetry(async () => {
    const r = await call(prompt, instructions);
    const d = parseDraftJson(r.out);
    let facts: FactSheet = {};
    try { facts = (JSON.parse(r.out.slice(r.out.indexOf("{"), r.out.lastIndexOf("}") + 1)) as { fact_sheet?: FactSheet }).fact_sheet ?? {}; } catch { /* draft parsed; sheet optional */ }
    return { draft: d, facts, usage: r.usage };
  });
  return { ...value, retries };
}

/** Native ES/PT version from the SAME fact sheet and English article (no new facts). */
export async function writeLocalized(lang: "es" | "pt", facts: FactSheet, en: Draft, sourceText: string) {
  const instructions = `${SYSTEM_PROMPT}\n${STANDARD}\nWrite natively in ${LANG[lang]} — natural and professional, not word-for-word. Use exactly the same facts, figures, currencies, names, titles, dates, periods, sources and attributions as the fact sheet and English article; add nothing. Names of companies and people stay unchanged.`;
  const prompt = `Language: ${LANG[lang]}\nFact sheet (the ONLY allowed facts):\n${JSON.stringify(facts)}\nEnglish article (same facts):\nTitle: ${en.title}\nDek: ${en.dek}\n${en.body_paragraphs.join("\n")}\nSource excerpt for exact names and figures:\n${sourceText.slice(0, 6000)}`;
  const { value, retries } = await withRetry(async () => {
    const r = await call(prompt, instructions);
    return { draft: parseDraftJson(r.out), usage: r.usage };
  });
  return { ...value, retries };
}
