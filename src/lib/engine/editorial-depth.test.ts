import { describe, expect, it, vi } from "vitest";
import fixture from "./fixtures/usana-recognition.json";
import { extractNewsFacts, renderNews, type NewsInput } from "./rss-writer";
import { groundDraft, draftHtml } from "./grounding";
import { autoVerificationProblems, stripHtml } from "./autopublish";
import { writeEnglish, writeLocalized } from "./writer.server";

const source: NewsInput = {
  headline: fixture.title,
  text: fixture.body_text,
  published: fixture.published_at,
  subjects: ["USANA", "USANA Health Sciences"],
  publication: "Direct Selling News",
  url: "https://directsellingnews.com/2026/11/03/usana-omega-3-supplement-earns-consumerlab-seal-of-approval",
};
describe("source-backed editorial depth", () => {
  it("uses the complete real source for detailed native articles, with no model or network", async () => {
    const network = vi.fn(() => {
      throw new Error("No network permitted");
    });
    vi.stubGlobal("fetch", network);
    try {
      const en = await writeEnglish(source);
      expect(en.facts.facts).toHaveLength(8);
      for (const lang of ["en", "es", "pt"] as const) {
        const draft =
          lang === "en"
            ? en.draft
            : (await writeLocalized(lang, en.facts, en.draft, source.text)).draft;
        const html = draftHtml(draft, lang);
        expect(stripHtml(html).split(/\s+/).length).toBeGreaterThanOrEqual(200);
        expect(draft.body_paragraphs.filter((p) => !p.startsWith("## "))).toHaveLength(7);
        expect(html).toContain("<h2>");
        expect(html).toContain("Kathryn Armstrong");
        expect(html).toContain("Brent Neidig");
        expect(html).toContain("Salt Lake City");
        expect(html).toContain("30");
        expect(
          groundDraft(draft, source.text + " " + source.headline + " " + source.publication)
            .open_questions,
        ).toEqual([]);
        expect(
          autoVerificationProblems({
            title: draft.title,
            dek: draft.dek,
            bodyHtml: html,
            evidence: source.text,
            primaryTier: "tier_d",
            primaryVerified: true,
            fastTrack: true,
            enhanced: false,
            selfNames: [source.publication],
          }),
        ).toEqual([]);
      }
      expect(network).not.toHaveBeenCalled();
      expect(en.usage.est_credits).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("does not pad sparse evidence or import details from the discovery headline", () => {
    const short = {
      ...source,
      text: source.text.split("\n")[0]!,
      headline: source.headline + " with manufacturing facility in Boston",
    };
    const sheet = extractNewsFacts(short);
    expect(sheet.facts.map((f) => f.kind)).toEqual([
      "recognition",
      "recognized_products",
      "recognition_scope",
    ]);
    const draft = renderNews(sheet, "es");
    expect(draft.body_paragraphs.join(" ")).not.toMatch(/Boston|Armstrong|Neidig|FDA|30/);
  });
  it("does not convert qualified or different testing statements into the supported statement", () => {
    for (const changed of [
      source.text.replace("We rigorously test", "We plan to rigorously test"),
      source.text.replace("helps validate the standards", "does not validate the standards"),
    ]) {
      expect(
        extractNewsFacts({ ...source, text: changed }).facts.some(
          (f) => f.kind === "testing_statement",
        ),
      ).toBe(false);
    }
    const missing = source.text.replace(
      "FDA-registered, GMP-certified",
      "not FDA-registered or GMP-certified",
    );
    expect(
      extractNewsFacts({ ...source, text: missing }).facts.some(
        (f) => f.kind === "manufacturing_standards",
      ),
    ).toBe(false);
  });
  it("adds multiple independently supported details to event coverage instead of stopping at six", () => {
    const input: NewsInput = {
      ...source,
      subjects: ["Acme"],
      headline: "Acme hosts Global Summit",
      text: "Acme hosted Global Summit. Acme operates in 30 countries. Acme has 200 employees. Acme was founded in 1985. Acme is headquartered in Madrid. Global Summit brought together 4000 people. Global Summit took place in Spain. Global Summit ran for six weeks. Acme unveiled 11 new products during Global Summit.",
    };
    const sheet = extractNewsFacts(input);
    expect(sheet.facts).toHaveLength(9);
    for (const lang of ["en", "es", "pt"] as const) {
      const d = renderNews(sheet, lang);
      expect(d.body_paragraphs.join(" ")).toMatch(/4000/);
      expect(d.body_paragraphs.join(" ")).toMatch(/11/);
      expect(groundDraft(d, input.text + " " + input.publication).open_questions).toEqual([]);
    }
  });
  it("ties prior experience and future responsibilities to the named appointee", () => {
    const input: NewsInput = {
      ...source,
      subjects: ["Acme"],
      headline: "Acme appoints Jane Roe as Chief Executive Officer",
      text: "Acme appointed Jane Roe as Chief Executive Officer. Jane Roe previously served as Chief Operating Officer at Beta Group. Jane Roe will oversee the company's operations in Spain. John Doe previously served as Chief Financial Officer at Other Group. Acme was not founded in 1985.",
    };
    const sheet = extractNewsFacts(input);
    expect(sheet.facts.map((f) => f.kind)).toEqual([
      "appointment",
      "prior_role",
      "appointment_scope",
    ]);
    expect(renderNews(sheet, "es").body_paragraphs.join(" ")).toMatch(
      /supervisará|responsabilidades anunciadas/,
    );
    expect(JSON.stringify(sheet)).not.toContain("John Doe");
  });
});
