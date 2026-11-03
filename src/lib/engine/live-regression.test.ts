import { it, expect } from "vitest";
import { extractNewsFacts, renderNews } from "./rss-writer";
import { groundDraft } from "./grounding";
import { sufficiency, isLowRiskSecondary } from "./brief";
import { sourceBrief } from "./source-brief";
const headline = "USANA Omega-3 Supplement Earns ConsumerLab Seal of Approval";
const text =
  "USANA Health Sciences received the ConsumerLab Seal of Approval for its BiOmega omega-3 supplement. The seal represents independent validation of quality, purity and label accuracy. BiOmega is one of seven USANA products currently approved by ConsumerLab.";
it("redacts a real RSS recognition as recognition, not medical efficacy or participant income", () => {
  const sheet = extractNewsFacts({
    text,
    headline,
    subjects: ["USANA"],
    url: "https://example.com/a",
    publication: "Direct Selling News",
    published: "2026-11-03",
  });
  expect(
    sufficiency(
      text +
        " Jane Smith, Chief Scientific Officer, said “The manufacturing process includes product testing.”",
      headline,
      ["USANA"],
    ).event,
  ).toBe(true);
  expect(isLowRiskSecondary("other", headline)).toBe(true);
  for (const lang of ["en", "es", "pt"] as const)
    expect(
      groundDraft(renderNews(sheet, lang), text + " " + headline + " Direct Selling News")
        .open_questions,
    ).toEqual([]);
});
it("keeps the unknown grammar fallback bounded and attributed, without a model or copied headline", () => {
  const input = {
    headline: "Acme launches Learning Network Platform",
    text: "Acme launched its new Learning Network Platform today. The platform includes training for 200 independent distributors.",
    subjects: ["Acme"],
    publication: "Industry News",
    url: "https://example.com",
    published: "2026-11-03",
  };
  const d = sourceBrief(input);
  expect(d).not.toBeNull();
  expect(d!.title).not.toBe(input.headline);
  expect(d!.body_paragraphs).toHaveLength(2);
  expect(
    groundDraft(d!, input.text + " " + input.headline + " Industry News").open_questions,
  ).toEqual([]);
  expect(sourceBrief({ ...input, text: input.text + " The product cures disease." })).toBeNull();
  expect(
    sourceBrief({ ...input, headline: "Acme plans to launch Learning Network Platform" }),
  ).toBeNull();
});

it("accepts a verified source publication date as evidence rather than inventing a missing date", () => {
  const d = {
    title: "MONAT world tour update",
    dek: "",
    body_paragraphs: ["The report was published on October 29, 2026."],
    seo_title: "",
    seo_description: "",
    open_questions: [],
  };
  expect(
    groundDraft(d, "MONAT world tour update. Source publication date: 2026-10-29.").open_questions,
  ).toEqual([]);
});
