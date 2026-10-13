import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { briefFacts, eventKey, eventPeriod, eventType, factScore, freshness, freshnessDays, isGenericTitle, REVIEW_TYPES, usesIndustryCover } from "./brief";
import { COVERS, DAILY_MAX, RUN_MAX, strongRelevance } from "./autodraft.server";
import { ANOMALY_CREDITS, MAX_INPUT_CHARS, WRITER_MODEL } from "./writer.server";

const NOW = Date.parse("2026-10-09T00:00:00Z");
const ago = (d: number) => new Date(NOW - d * 86400_000).toISOString();
const AUTODRAFT = readFileSync("src/lib/engine/autodraft.server.ts", "utf8");

describe("AI News engine rules", () => {
  it("freshness: 7 days for corporate news, 30 for financial results; unknown date is not automatic", () => {
    expect(freshness(ago(6), NOW, freshnessDays(eventType("Mary Kay appoints Jane Roe as CEO")))).toBe("fresh");
    expect(freshness(ago(10), NOW, freshnessDays(eventType("Mary Kay appoints Jane Roe as CEO")))).toBe("stale");
    expect(freshness(ago(25), NOW, freshnessDays(eventType("Nu Skin reports first-quarter 2026 results")))).toBe("fresh");
    expect(freshness(ago(31), NOW, freshnessDays(eventType("Nu Skin reports first-quarter 2026 results")))).toBe("stale");
    expect(freshness(null, NOW)).toBe("unknown");
  });
  it("titles: quarter and year are recognised; generic titles are blocked", () => {
    expect(eventPeriod("Nu Skin reports first-quarter 2026 results")).toBe("Q1 2026");
    expect(eventPeriod("Herbalife to announce Q3 2026 results")).toBe("Q3 2026");
    expect(isGenericTitle("Nu Skin reports financial results")).toBe(true);
    expect(isGenericTitle("Amway announces expansion")).toBe(true);
    expect(isGenericTitle("Nu Skin reports first-quarter 2026 financial results")).toBe(false);
  });
  it("duplicates: same company + event + period from another source is one story; a new quarter is not", () => {
    expect(eventKey("c1", "Nu Skin Reports First-Quarter 2026 Results")).toBe(eventKey("c1", "Nu Skin announces Q1 2026 results, revenue down"));
    expect(eventKey("c1", "Nu Skin reports first-quarter 2026 results")).not.toBe(eventKey("c1", "Nu Skin reports second-quarter 2026 results"));
    expect(AUTODRAFT).toMatch(/source URL already used/);
  });
  it("financial, legal and unclassified stories go to an editor; low-risk types may auto-publish", () => {
    for (const h of ["Nu Skin reports Q2 2026 results", "FTC files complaint against X", "Company Y files for bankruptcy"]) expect(REVIEW_TYPES.has(eventType(h))).toBe(true);
    for (const h of ["Mary Kay appoints Jane Roe as chief executive officer", "Amway expands operations into Vietnam", "Herbalife partners with Z"]) expect(REVIEW_TYPES.has(eventType(h))).toBe(false);
  });
  it("covers: industry cover for financial/regulatory news, corporate cover otherwise", () => {
    expect(usesIndustryCover(eventType("Nu Skin reports Q2 2026 results"))).toBe(true);
    expect(usesIndustryCover(eventType("Amway expands operations into Vietnam"))).toBe(false);
    expect(COVERS.corporate).not.toBe(COVERS.industry);
    expect(AUTODRAFT).not.toMatch(/AUTO_IMAGE_REUSED/); // no automatic reuse of old company photos
  });
  it("unrelated wire lead is rejected before any AI call", () => {
    expect(strongRelevance("Class action filed against XYZ Corp on behalf of shareholders.", [])).toBe(false);
    expect(AUTODRAFT.indexOf("strongRelevance(`")).toBeLessThan(AUTODRAFT.indexOf("writeEnglish("));
  });
  it("all deterministic gates run before the first AI call", () => {
    const ai = AUTODRAFT.indexOf("await writeEnglish(");
    for (const gate of ["AUTO_LEAD_DUPLICATE", "AUTO_LEAD_STALE", "AUTO_BRIEF_INSUFFICIENT", "SOURCE_INPUT_TOO_LARGE"]) expect(AUTODRAFT.indexOf(gate)).toBeLessThan(ai);
  });
  it("limits: 6,000-token input, 0.30 anomaly flag, 2 per run, 12 per day, gpt-6-astra", () => {
    expect(MAX_INPUT_CHARS).toBe(24000);
    expect(ANOMALY_CREDITS).toBe(0.3);
    expect(RUN_MAX).toBe(2);
    expect(DAILY_MAX).toBe(12);
    expect(WRITER_MODEL).toBe("openai/gpt-6-astra");
  });
  it("AI failure never publishes a template and never stops later stories", () => {
    expect(AUTODRAFT).not.toMatch(/buildBrief/);
    expect(AUTODRAFT).toMatch(/AUTO_DRAFT_FAILED[\s\S]*continue;/);
  });
  it("a failed ES/PT version stays pending without blocking English", () => {
    expect(AUTODRAFT).toMatch(/pending\[lang\] =/);
    expect(AUTODRAFT).toMatch(/if \(auto\.outcome === "published"\)/);
  });
  it("substantive facts outrank boilerplate (sufficiency gate)", () => {
    expect(factScore("A replay of the webcast will be available for 30 days.")).toBe(-1);
    expect(briefFacts("Net sales rose 12% to $1.2 billion in the third quarter of 2026.\nThe company appointed Jane Roe as Chief Financial Officer in October 2026.").length).toBe(2);
  });
});

import { isLowRiskSecondary } from "./brief";
describe("low-risk general industry news", () => {
  it("unclassified industry news is not forced to review", () => expect(REVIEW_TYPES.has("other")).toBe(false));
  it("general news auto-publishes only without sensitive topics", () => {
    expect(isLowRiskSecondary("other", "Company X celebrates 20 years in Mexico")).toBe(true);
    expect(isLowRiskSecondary("other", "Company X distributors earn record commissions")).toBe(false);
  });
});
