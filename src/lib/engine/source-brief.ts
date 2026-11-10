// Conservative English RSS brief for complete, low-risk source articles outside the slot grammar.
// Uses an original event headline and at most two short verbatim quotations, explicitly attributed.
import type { NewsInput } from "./rss-writer";
import type { Draft } from "./grounding";
import { eventType, factScore, isLowRiskSecondary } from "./brief";

const EVENTS: Record<string, string> = {
  launches: "launch",
  introduces: "introduction",
  unveils: "unveiling",
  opens: "opening",
  expands: "expansion",
  partners: "partnership",
  appoints: "appointment",
  names: "appointment",
  hosts: "event",
  celebrates: "milestone",
  receives: "recognition",
  wins: "award",
  earns: "recognition",
  named: "recognition",
  honored: "recognition",
  honoured: "recognition",
  joins: "participation",
};
export function sourceBrief(input: NewsInput): Draft | null {
  if (!isLowRiskSecondary(eventType(input.headline), `${input.headline} ${input.text}`))
    return null;
  const m =
    /^(.+?) (launches|introduces|unveils|opens|expands|partners|appoints|names|hosts|celebrates|receives|wins|earns|named|honored|honoured|joins) (.+)$/i.exec(
      input.headline,
    );
  const subjects = (input.subjects ?? []).filter((name) => name.trim().length > 2);
  let subject: string | undefined;
  let detail: string | undefined;
  let kind = "update";
  if (m && subjects.some((name) => name.toLowerCase() === m[1]!.toLowerCase())) {
    subject = m[1]!; detail = m[3]!; kind = EVENTS[m[2]!.toLowerCase()]!;
  } else {
    // A complete source does not need to fit a fixed list of headline verbs.
    // Only an explicitly matched company is used; future/conditional wording remains held.
    if (/\b(?:plans? to|proposes?|expects? to|may|might|could|will|would|to (?:launch|open|acquire|announce))\b/i.test(input.headline)) return null;
    subject = subjects.sort((a, b) => b.length - a.length).find((name) => input.headline.toLowerCase().startsWith(`${name.toLowerCase()} `));
    detail = subject ? input.headline.slice(subject.length).trim() : undefined;
  }
  if (!subject || !detail || (kind === "update" && detail.split(/\s+/).length < 3)) return null;
  const title = `${subject}: ${detail} — ${kind}`;
  if (title.length > 200 || title.length < 15) return null;
  const quotes = [
    ...new Set(
      input.text
        .split(/\n+|(?<=[.!?])\s+(?=[A-Z])/)
        .map((s) => s.trim())
        .filter(
          (s) =>
            s.length >= 40 &&
            s.length <= 160 &&
            !/["“”]|https?:|\b(?:about|subscribe|copyright|contact|forward-looking)\b/i.test(s) &&
            /[.!?]$/.test(s) &&
            factScore(s) >= 1,
        ),
    ),
  ].slice(0, 2);
  if (quotes.length < 2) return null;
  return {
    title,
    dek: `${input.publication} reports on ${subject}'s ${kind}.`,
    body_paragraphs: quotes.map((q) => `According to ${input.publication}: “${q}”`),
    seo_title: title,
    seo_description: `Source: ${input.publication}. ${input.headline}`,
    open_questions: [],
  };
}
