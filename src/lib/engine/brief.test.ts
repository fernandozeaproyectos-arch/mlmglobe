import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildBrief, briefHeadline, originalHeadline } from "./brief";
import { strongRelevance } from "./autodraft.server";
import { draftHtml } from "./grounding";
import { autoVerificationProblems } from "./autopublish";

const SRC = "Mary Kay operates in 40 markets worldwide since 1963 and serves millions of people.\nRyan Rogers was appointed CEO of Mary Kay in 2023 after a career in finance.\nThe company opened 12 new training centers in 2026 across Europe.";
const base = { dek: null, evidence: SRC, primaryTier: "tier_b", primaryVerified: true, enhanced: false, selfNames: ["Mary Kay Newsroom"], fastTrack: true };
const check = (title: string, body: string, sourceHeadline: string | null = null) => autoVerificationProblems({ ...base, title, bodyHtml: `<p>${body}</p>`, sourceHeadline });

describe("zero-AI News brief", () => {
  it("AI calls live only in the writer module, never in the gates", () => {
    const code = readFileSync("src/lib/engine/autodraft.server.ts", "utf8");
    expect(code).not.toMatch(/ai\.gateway|LOVABLE_API_KEY/);
  });
  it("headline is the source headline, cleaned only", () => {
    expect(briefHeadline("  Mary Kay   Opens Centers™ ")).toBe("Mary Kay Opens Centers");
  });
  it("builds an attributed brief that passes the existing checks", () => {
    const b = buildBrief({ headline: "Mary Kay Names Ryan Rogers CEO", label: "Mary Kay Newsroom", subject: "Mary Kay", text: SRC })!;
    expect(b.body_paragraphs.at(-1)).toBe("Source: Mary Kay Newsroom.");
    expect(check(b.title, draftHtml(b, "en").replace(/^<p>|<\/p>$/g, ""), "Mary Kay Names Ryan Rogers CEO")).toEqual([]);
  });
  it("too few facts goes to editor review (no brief)", () => {
    expect(buildBrief({ headline: "Mary Kay News", label: "Mary Kay Newsroom", subject: "Mary Kay", text: "Short text with no figures at all here, really nothing more." })).toBeNull();
  });
  it("headline equal to the source headline is not parsed as one giant name", () => {
    expect(check("Mary Kay Highlights Ryan Rogers", "Ryan Rogers was appointed CEO of Mary Kay in 2023.", "Mary Kay Highlights Ryan Rogers")).toEqual([]);
  });
  it("a different headline is still checked", () => {
    expect(check("Mary Kay Highlights Jane Doe", "Mary Kay operates in 40 markets.", "Mary Kay Highlights Ryan Rogers").join()).toMatch(/name: .*Jane Doe/);
  });
  it("Ryan Rogers stays a real person; an unsupported person is blocked", () => {
    expect(check("x", "Ryan Rogers was appointed CEO in 2023.").join()).not.toMatch(/Ryan Rogers/);
    expect(check("x", "John Smithers was appointed CEO in 2023.").join()).toMatch(/John Smithers/);
  });
  it("unsupported company and figure are blocked", () => {
    expect(check("x", "Mary Kay partnered with Zentrova Holdings.").join()).toMatch(/Zentrova Holdings/);
    expect(check("x", "Mary Kay operates in 55 markets.").join()).toMatch(/figure: 55/);
  });
  it("sensitive and legal claims still need an editor", () => {
    expect(check("x", "Mary Kay operates in 40 markets and its products cure disease.")).toContain("sensitive_claim_requires_editor");
    expect(check("Amway Announces FTC Settlement", "Amway entered into a settlement agreement with the FTC.")).toContain("legal_matter_requires_editor");
  });

  it("unrelated PR Newswire class action is rejected before brief", () => {
    expect(strongRelevance("Corboy & Demetrio files Lawsuit for Family of Frankfort Girl Killed by School Bus. The lawsuit was filed in court.", [])).toBe(false);
  });
  it("unrelated investor alert is rejected before brief", () => {
    expect(strongRelevance("AppLovin Investors: Class Action Lawsuit Filed; shareholders and distributors may contact the firm.", [])).toBe(false);
  });
  it("real MLM company match can reach the brief builder", () => {
    expect(strongRelevance("Herbalife to Announce Third Quarter 2026 Results", ["Herbalife"])).toBe(true);
    expect(strongRelevance("Survey of the direct selling channel", [])).toBe(true);
  });
  it("generic one-word company name is not a match", () => {
    expect(strongRelevance("Smart choices for life", ["Smart", "Life"])).toBe(false);
  });
  it("source headline is never used verbatim; original headline is deterministic", () => {
    const t = originalHeadline("Herbalife to Announce Third Quarter 2026 Results on November 2", "Herbalife");
    expect(t).toBe("Herbalife sets date for financial results");
    expect(originalHeadline("Herbalife sets date for financial results", "Herbalife")).toBeNull();
    expect(originalHeadline("Mary Kay Highlights Ryan Rogers", "Mary Kay")).toBeNull();
    expect(originalHeadline("Herbalife Names CEO", null)).toBeNull();
  });
  it("unsupported headline fact is blocked", () => {
    expect(check("Mary Kay acquires Zentrova Holdings", "Mary Kay operates in 40 markets.", "Mary Kay Names Ryan Rogers CEO").join()).toMatch(/Zentrova Holdings/);
  });
});
