// Server adapter for the deterministic RSS editorial writer. Never calls an AI gateway.
import { extractNewsFacts, renderNews, type NewsFacts, type NewsInput } from "./rss-writer";
import { sourceBrief } from "./source-brief";
import { EditorialHold } from "./rss-writer";
import type { Draft } from "./grounding";

export const WRITER_MODEL = "rss-rules-v2";
export const MAX_INPUT_CHARS = 24000;
export type FactSheet = NewsFacts & { brief?: boolean };
export type Usage = { input_tokens: number; output_tokens: number; est_credits: number; anomaly: boolean };
const result = (draft: Draft) => ({ draft, usage: { input_tokens: 0, output_tokens: 0, est_credits: 0, anomaly: false } as Usage, retries: 0 });

export async function writeEnglish(input: NewsInput) {
  if (input.text.length > MAX_INPUT_CHARS) throw new Error("SOURCE_INPUT_TOO_LARGE");
  try {
    const facts: FactSheet = extractNewsFacts(input);
    return { ...result(renderNews(facts, "en")), facts };
  } catch (error) {
    if (!(error instanceof EditorialHold) || /HEADLINE_MODALITY/.test(error.message)) throw error;
    const draft = sourceBrief(input);
    if (!draft) throw error;
    const facts: FactSheet = { facts: [], publication: input.publication, url: input.url, headline: input.headline, published: input.published, brief: true };
    return { ...result(draft), facts };
  }
}

// Legacy drafts without structured facts stay pending; there is no AI fallback.
export async function writeLocalized(lang: "es" | "pt", facts: FactSheet, _en: Draft, _sourceText: string) {
  if (facts.brief) throw new EditorialHold("RSS_BRIEF_TRANSLATION_PENDING: original-language quotations require localized editorial review");
  return result(renderNews(facts, lang));
}
