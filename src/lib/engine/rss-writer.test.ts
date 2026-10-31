import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { extractNewsFacts, renderNews, EditorialHold, type NewsInput } from "./rss-writer";
import { LEXICON, ATTRIBUTION, PLACES } from "./editorial-lexicon";
import { groundDraft, draftHtml } from "./grounding";
import { autoVerificationProblems } from "./autopublish";
import { writeEnglish, writeLocalized } from "./writer.server";

const input: NewsInput = {
  publication: "Direct Selling News",
  url: "https://example.com/news/appointment",
  published: "2026-10-30",
  headline: "Acme appoints Jane Roe as Chief Executive Officer",
  subjects: ["Acme"],
  text: "Acme appointed Jane Roe as Chief Executive Officer, effective November 1, 2026. Acme operates in 30 countries.",
};
afterEach(() => vi.unstubAllGlobals());

describe("zero-AI RSS newsroom", () => {
  it("extracts and renders all three languages without any network call, key or tokens", async () => {
    const network = vi.fn(() => {
      throw new Error("Network must never be used by the writer");
    });
    vi.stubGlobal("fetch", network);
    const en = await writeEnglish(input);
    expect(en.facts.facts.map((f) => f.kind)).toEqual(["appointment", "effective", "countries"]);
    expect(en.usage).toEqual({ input_tokens: 0, output_tokens: 0, est_credits: 0, anomaly: false });
    for (const lang of ["en", "es", "pt"] as const) {
      const draft =
        lang === "en"
          ? en.draft
          : (await writeLocalized(lang, en.facts, en.draft, input.text)).draft;
      expect(draft.title).not.toBe(input.headline);
      expect(draft.body_paragraphs.join(" ")).toContain("Jane Roe");
      expect(draft.body_paragraphs.join(" ")).toContain("30");
      expect(draft.body_paragraphs.join(" ")).toContain(input.publication);
      expect(draft.body_paragraphs.length).toBe(3);
      const grounded = groundDraft(draft, `${input.text} ${input.headline} ${input.publication}`);
      expect(grounded.open_questions).toEqual([]);
      expect(grounded.removed).toBe(0);
    }
    expect(network).not.toHaveBeenCalled();
  });
  it("keeps deterministic variation stable for retries and varies stories", () => {
    const facts = extractNewsFacts(input);
    expect(renderNews(facts, "es")).toEqual(renderNews(facts, "es"));
    const variations = new Set(
      Array.from({ length: 25 }, (_, i) =>
        renderNews({ ...facts, url: `${input.url}/${i}` }, "en").body_paragraphs.join(" "),
      ),
    );
    expect(variations.size).toBeGreaterThan(3);
  });
  it.each([
    "Acme did not appoint Jane Roe as Chief Executive Officer.",
    "Acme may appoint Jane Roe as Chief Executive Officer.",
    "Acme plans to appoint Jane Roe as Chief Executive Officer.",
    "Acme appointed Jane Roe as Chief Executive Officer, subject to approval.",
    "Acme allegedly appointed Jane Roe as Chief Executive Officer.",
    "“Acme appointed Jane Roe as Chief Executive Officer.”",
    "Acme will acquire Beta Group.",
    "Acme has not acquired Beta Group.",
  ])("does not turn uncertain, denied, quoted or planned events into facts: %s", (text) => {
    expect(() =>
      extractNewsFacts({ ...input, text: `${text} Acme operates in 30 countries.` }),
    ).toThrow(EditorialHold);
  });
  it("rejects a lone fact, boilerplate, unsupported grammar and unrelated companies", () => {
    for (const text of [
      "Acme appointed Jane Roe as Chief Executive Officer.",
      "Subscribe to our newsletter.",
      "Acme is a global leader. Acme operates in 30 countries.",
      "Other Corp appointed Jane Roe as Chief Executive Officer. Other Corp has 200 employees.",
    ]) {
      expect(() => extractNewsFacts({ ...input, text })).toThrow(EditorialHold);
    }
  });
  it("does not use discovery headline as evidence of an event", () => {
    expect(() =>
      extractNewsFacts({
        ...input,
        text: "Acme has 200 employees. Acme operates in 30 countries.",
      }),
    ).toThrow(EditorialHold);
  });
  it("does not silently drop qualifiers, make a launch from an introduction, or turn agreement into partnership", () => {
    for (const text of [
      "Acme launched New Product in a test market.",
      "Acme introduced New Product.",
      "Acme signed an agreement with Beta Group.",
    ]) {
      expect(() =>
        extractNewsFacts({ ...input, text: `${text} Acme operates in 30 countries.` }),
      ).toThrow(EditorialHold);
    }
  });
  it("keeps future events in the future in all languages", () => {
    const sheet = extractNewsFacts({
      ...input,
      headline: "Acme will host Global Summit",
      text: "Acme will host Global Summit. Acme operates in 30 countries.",
    });
    expect(renderNews(sheet, "en").body_paragraphs[0]).toMatch(/will|scheduled/);
    expect(renderNews(sheet, "es").body_paragraphs[0]).toMatch(/será|tendrá|previsto/);
    expect(renderNews(sheet, "pt").body_paragraphs[0]).toMatch(/será|terá|programada/);
  });
  it.each(Object.keys(PLACES))(
    "localizes supported geography without weakening grounding: %s",
    (place) => {
      const source = `Acme expanded operations into ${place}. Acme operates in 30 countries.`;
      const sheet = extractNewsFacts({
        ...input,
        headline: `Acme expands operations into ${place}`,
        text: source,
      });
      for (const lang of ["en", "es", "pt"] as const) {
        const draft = renderNews(sheet, lang);
        const problems = autoVerificationProblems({
          title: draft.title,
          dek: draft.dek,
          bodyHtml: draftHtml(draft, lang),
          evidence: `${source} ${input.publication}. This report covers the company announcement and provides background on its international operations for the direct selling industry.`,
          primaryTier: "tier_b",
          primaryVerified: true,
          enhanced: false,
          fastTrack: true,
        });
        expect(problems).toEqual([]);
      }
    },
  );
  it.each([
    ["Acme lanza New Product", "Acme lanzó New Product. Acme opera en 30 países."],
    ["Acme lançou New Product", "Acme lançou New Product. Acme opera em 30 países."],
    [
      "Acme amplía operaciones a México",
      "Acme amplió sus operaciones a México. Acme cuenta con 200 empleados.",
    ],
  ])("uses native ES/PT source clauses without free-text translation: %s", (headline, text) => {
    const sheet = extractNewsFacts({ ...input, headline, text });
    for (const lang of ["en", "es", "pt"] as const)
      expect(
        groundDraft(renderNews(sheet, lang), `${text} ${input.publication}`).open_questions,
      ).toEqual([]);
  });
  it("does not write a historical or unrelated event as the headline development", () => {
    expect(() =>
      extractNewsFacts({
        ...input,
        text: "Acme appointed John Smith as Chief Executive Officer. Acme operates in 30 countries.",
      }),
    ).toThrow("RSS_RULES_EVENT_MISMATCH");
    expect(() =>
      extractNewsFacts({
        ...input,
        headline: "Acme plans to appoint Jane Roe as Chief Executive Officer",
      }),
    ).toThrow("RSS_RULES_HEADLINE_MODALITY");
  });
  it.each([
    [
      "Mary Kay Launches K-Beauty Texture Edit",
      "Mary Kay",
      "Mary Kay Inc. announced the debut of the K-Beauty Texture Edit, inspired by skin care trends found in Korea.",
    ],
    [
      "Zinzino Names Anna Svensson Chief Financial Officer",
      "Zinzino",
      "Zinzino AB has appointed Anna Svensson as its new Chief Financial Officer, effective November 1.",
    ],
    [
      "USANA Partners with University of Utah",
      "USANA",
      "USANA Health Sciences announced a partnership with the University of Utah to support student athletes through nutrition education.",
    ],
  ])("reuses the project's existing newsroom examples: %s", (headline, subject, text) => {
    const sheet = extractNewsFacts({
      ...input,
      headline,
      subjects: [subject, subject === "USANA" ? "USANA Health Sciences" : subject],
      text,
    });
    expect(sheet.facts.length).toBeGreaterThanOrEqual(2);
    for (const lang of ["en", "es", "pt"] as const)
      expect(
        groundDraft(renderNews(sheet, lang), `${text} ${headline} ${input.publication}`)
          .open_questions,
      ).toEqual([]);
  });
  it("does not fabricate a translation for legacy AI drafts without structured facts", async () => {
    await expect(writeLocalized("es", {} as never, {} as never, input.text)).rejects.toThrow(
      "RSS_RULES_NO_FACT_SHEET",
    );
  });
  it("contains an extensive controlled glossary with complete trilingual constructions", () => {
    const constructions = Object.values(LEXICON).flatMap((languages) =>
      Object.values(languages).flat(),
    );
    expect(constructions.length).toBeGreaterThanOrEqual(100);
    expect(Object.values(ATTRIBUTION).flat().length).toBe(12);
  });
  it("removes the gateway from all news generation paths", () => {
    for (const file of [
      "writer.server.ts",
      "engine.functions.ts",
      "rss-writer.ts",
      "reeval.server.ts",
    ]) {
      const code = readFileSync(`src/lib/engine/${file}`, "utf8");
      expect(code).not.toMatch(/ai\.gateway|LOVABLE_API_KEY|streamDraft/);
    }
  });
});
