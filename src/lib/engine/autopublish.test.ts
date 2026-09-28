import { describe, expect, it } from "vitest";
import { autoVerificationProblems, explainCompanyStatement, findCompanyStatement, mentionsMatter } from "./autopublish";

const ev = "The Federal Trade Commission (FTC) alleges Acme misled consumers. The proposed order would require Acme to pay $225 million. ".repeat(3);
const base = { title: "FTC Proposed $225 Million Order Against Acme", dek: null, evidence: ev, primaryTier: "tier_a", primaryVerified: true, enhanced: true };

describe("automatic verification", () => {
  it("passes a grounded, attributed story", () => {
    expect(autoVerificationProblems({ ...base, bodyHtml: "<p>The FTC alleges Acme misled consumers. The proposed order would require Acme to pay $225 million.</p>" })).toEqual([]);
  });
  it("sends open verification items to review", () => {
    expect(autoVerificationProblems({ ...base, bodyHtml: "<p>The FTC alleges it.</p><h2>To verify before publication</h2>" })).toContain("open_verification_items");
  });
  it("rejects figures not in the evidence", () => {
    expect(autoVerificationProblems({ ...base, bodyHtml: "<p>The FTC alleges Acme must pay $999 million.</p>" }).some((r) => r.includes("999"))).toBe(true);
  });
  it("rejects invented quotations", () => {
    expect(autoVerificationProblems({ ...base, bodyHtml: '<p>Acme said "we did nothing wrong at all" in a statement.</p>' }).some((r) => r.includes("quote"))).toBe(true);
  });
  it("rejects unattributed allegations", () => {
    expect(autoVerificationProblems({ ...base, bodyHtml: "<p>Acme misled consumers with a deceptive scheme.</p>", evidence: `${ev} deceptive scheme` })).toContain("unattributed_allegation");
  });
  it("requires tier A/B primary on sensitive stories", () => {
    expect(autoVerificationProblems({ ...base, primaryTier: "tier_c", bodyHtml: "<p>The FTC alleges Acme misled consumers.</p>" })).toContain("primary_not_tier_a_or_b");
  });
});

describe("fact-check parsing corrections", () => {
  it("does not merge a heading with the next sentence into one name", () => {
    expect(autoVerificationProblems({ ...base, bodyHtml: "<h2>Procedural Status</h2><p>The FTC alleges Acme misled consumers.</p>" }).some((r) => r.includes("The FTC"))).toBe(false);
  });
  it("allows the configured publication name only", () => {
    const b = { ...base, bodyHtml: "<p>The FTC alleges Acme misled consumers. MLM Globe will update this report.</p>" };
    expect(autoVerificationProblems({ ...b, selfNames: ["MLM Globe"] })).toEqual([]);
    expect(autoVerificationProblems(b)).toContain("unsupported name: MLM Globe");
  });
  it("still flags a genuine company statement in evidence for editorial review", () => {
    const s = findCompanyStatement("Acme said it disagrees with the complaint.", ["Acme"])!;
    expect(explainCompanyStatement(s, ["Acme"])).toMatch(/"Acme".*"said"/);
  });
});

describe("company response search", () => {
  it("finds nothing when there is no statement (never invented)", () => {
    expect(findCompanyStatement("Shop our products today.", ["Acme"])).toBeNull();
  });
  it("detects a company statement", () => {
    expect(findCompanyStatement("Acme said it disagrees with the complaint.", ["Acme"])).toContain("Acme said");
  });
  it("flags an official page that mentions the matter", () => {
    expect(mentionsMatter("Update on the FTC matter", ["FTC"])).toBe(true);
  });
});
