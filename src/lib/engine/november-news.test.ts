import { describe, expect, it } from "vitest";
import { eventType, sameStoryEvent, sufficiency } from "./brief";
import { sourceBrief } from "./source-brief";
import { groundDraft, draftHtml } from "./grounding";
import { autoVerificationProblems } from "./autopublish";

describe("November live newsroom regression", () => {
  it("does not suppress different Amway openings or recognition as one company/category", () => {
    expect(sameStoryEvent("Amway Opens $2.9 Million Automated Warehouse in Australia", "Amway Opens a Warehouse in Vietnam", ["Amway"])).toBe(false);
    expect(sameStoryEvent("Amway Named a Michigan Top Workplace", "Amway Names Jane Roe as President", ["Amway"])).toBe(false);
    expect(sameStoryEvent("Amway Named a Michigan Top Workplace", "Amway Named a Michigan Top Workplace, Recognized for Employee-Driven Culture", ["Amway"])).toBe(true);
  });
  it("keeps financial period duplicates while distinguishing unrelated annual events", () => {
    expect(sameStoryEvent("Nu Skin Reports Q3 2026 Financial Results", "Nu Skin announces third quarter 2026 results", ["Nu Skin"])).toBe(true);
    expect(sameStoryEvent("Nu Skin Reports Q3 2026 Financial Results", "Nu Skin Reports Q4 2026 Financial Results", ["Nu Skin"])).toBe(false);
    expect(sameStoryEvent("Amway Opens Warehouse in Australia in 2026", "Amway Opens Warehouse in Canada in 2026", ["Amway"])).toBe(false);
  });
  it.each([
    "Amway Joins Industry Leaders to Advance the Future of Wellness and Healthspan",
    "Immunotec Honored for Achievement in Research and Development",
    "Plexus Celebrates 50 Million Meals Donated",
    "Shopify Buys Shop.com Domain Name in $100 Million Deal from Market America",
  ])("recognizes a specific event in %s without inventing source facts", (headline) => {
    const result = sufficiency('Amway Company participated in the conference in November 2026. The event included a panel with the Global Business Council.', headline, ["Amway"]);
    expect(result.event).toBe(true);
    expect(result.reasons).not.toContain("no specific event");
  });
  it("does not treat a workplace award as a leadership appointment or election results as corporate finances", () => {
    expect(eventType("Amway Named a Michigan Top Workplace")).toBe("event");
    expect(eventType("Q&A with DSA CEO on Election Results")).not.toBe("results");
    expect(eventType("Tastefully Simple and Purium Exit Network Marketing Model")).toBe("closure");
  });
  it("can prepare an attributed workplace brief from two short source facts without AI", () => {
    const draft = sourceBrief({ headline: "Amway Named a Michigan Top Workplace", publication: "Direct Selling News", subjects: ["Amway"], url: "https://example.com/news", published: "2026-11-09", text: "Amway was named a Michigan Top Workplace in the 2026 employee survey. The company operates in 30 markets and employs 500 people in Michigan. Employee responses formed the basis of the recognition, according to the report." });
    expect(draft?.title).toContain("recognition");
    expect(draft?.body_paragraphs).toHaveLength(2);
    const evidence = "Amway Named a Michigan Top Workplace. Amway was named a Michigan Top Workplace in the 2026 employee survey. The company operates in 30 markets and employs 500 people in Michigan. Employee responses formed the basis of the recognition, according to the report. Direct Selling News";
    const grounded = groundDraft(draft!, evidence);
    expect(grounded.open_questions).toEqual([]);
    expect(autoVerificationProblems({ title: grounded.title, dek: grounded.dek, bodyHtml: draftHtml(grounded, "en"), evidence, primaryTier: "tier_d", primaryVerified: true, enhanced: false, selfNames: ["Direct Selling News", "MLM Globe"], fastTrack: true, sourceHeadline: "Amway Named a Michigan Top Workplace" })).toEqual([]);
  });
  it("does not remove evidence sufficiency or sensitive-topic requirements", () => {
    expect(sufficiency("Amway celebrates an award.", "Amway Celebrates a Workplace Award", ["Amway"]).ok).toBe(false);
    expect(sourceBrief({headline:"Amway Joins Industry Leaders",publication:"Amway",subjects:["Amway"],url:"https://example.com",published:"2026-11-09",text:"The product cures disease."})).toBeNull();
  });
});
