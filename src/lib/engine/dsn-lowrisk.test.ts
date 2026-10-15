import { describe, expect, it } from "vitest";
import { unsupportedClaims } from "./grounding";
import { isLowRiskSecondary } from "./brief";

const SRC = "Atomy ranked first on the Great Place to Work list of Best Workplaces in Asia, Direct Selling News reported. ASEA's Redox supplement won Silver at the Best in Biz Awards 2026 International.";

describe("DSN low-risk news", () => {
  it("accepts 'Atomy Takes Top Position' as a phrase", () => {
    expect(unsupportedClaims("Atomy Takes Top Position", SRC)).toEqual([]);
  });
  it("accepts ordinary capitalised award headlines", () => {
    expect(unsupportedClaims("ASEA Supplement Earns Silver at Best in Biz Awards", `${SRC} supplement`)).toEqual([]);
  });
  it("rejects an invented person", () => {
    expect(unsupportedClaims("Atomy CEO John Smith thanked staff.", SRC).join()).toContain("John Smith");
  });
  it("rejects an organization not in the source", () => {
    expect(unsupportedClaims("The prize was given by Acme Foundation.", SRC).join()).toContain("Acme Foundation");
  });
  it("treats a DSN award story as low risk", () => {
    expect(isLowRiskSecondary("event", "ASEA supplement earned Silver at the Best in Biz Awards")).toBe(true);
  });
  it("keeps financial, health, legal and income topics in review", () => {
    expect(isLowRiskSecondary("results", "Company reports Q3 revenue")).toBe(false);
    expect(isLowRiskSecondary("launch", "New product treats disease")).toBe(false);
    expect(isLowRiskSecondary("event", "Company faces lawsuit in court")).toBe(false);
    expect(isLowRiskSecondary("event", "Distributors earn record commissions")).toBe(false);
  });
  it("flags an unsupported central fact (headline) so the story goes to review", () => {
    expect(unsupportedClaims("Atomy Wins Gold at Stevie Awards in 2027", SRC).length).toBeGreaterThan(0);
  });
});
