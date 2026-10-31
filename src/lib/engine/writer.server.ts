// Server adapter for the deterministic RSS editorial writer. Never calls an AI gateway.
import { extractNewsFacts, renderNews, type NewsFacts, type NewsInput } from "./rss-writer";
import type { Draft } from "./grounding";

export const WRITER_MODEL = "rss-rules-v1";
export const MAX_INPUT_CHARS = 24000;
export type FactSheet = NewsFacts;
export type Usage = { input_tokens: number; output_tokens: number; est_credits: number; anomaly: boolean };
const result = (draft: Draft) => ({ draft, usage: { input_tokens: 0, output_tokens: 0, est_credits: 0, anomaly: false } as Usage, retries: 0 });

export async function writeEnglish(input: NewsInput) {
  if (input.text.length > MAX_INPUT_CHARS) throw new Error("SOURCE_INPUT_TOO_LARGE");
  const facts = extractNewsFacts(input);
  return { ...result(renderNews(facts, "en")), facts };
}

// Legacy drafts without structured facts stay pending; there is no AI fallback.
export async function writeLocalized(lang: "es" | "pt", facts: FactSheet, _en: Draft, _sourceText: string) {
  return result(renderNews(facts, lang));
}
