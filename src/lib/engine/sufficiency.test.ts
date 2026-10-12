import { describe, expect, it } from "vitest";
import { sufficiency } from "./brief";

describe("pre-AI sufficiency", () => {
  it("launch without figures but with products and details passes (Mary Kay)", () => {
    const r = sufficiency(`Mary Kay Inc. announced the debut of the K-Beauty Texture Edit, inspired by skin care trends found in Korea. The collection features three Korea-made products, including:
 - Mary Kay Melt-In Cleansing Balm – a cleanser featuring rice bran oil
 - Mary Kay Snail Gel Face Patches – cooling hydrogel face patches
“The K-Beauty Texture Edit brings that spirit to life,” said Dr. Lucy Gildea, Mary Kay Inc. Chief Brand and Scientific Officer.`, "Mary Kay Launches K-Beauty Texture Edit", ["Mary Kay"]);
    expect(r.ok).toBe(true);
    expect(r.details.length).toBeGreaterThanOrEqual(2);
  });
  it("appointment with name, role and company passes", () => {
    expect(sufficiency("Zinzino AB has appointed Anna Svensson as its new Chief Financial Officer, effective November 1. She joins from Oriflame in Stockholm, Sweden.", "Zinzino Names Anna Svensson Chief Financial Officer", ["Zinzino"]).ok).toBe(true);
  });
  it("partnership with organizations and scope passes", () => {
    expect(sufficiency("USANA Health Sciences announced a partnership with the University of Utah to support student athletes through nutrition education. The program will begin in the 2026 season.", "USANA Partners with University of Utah", ["USANA"]).ok).toBe(true);
  });
  it("generic promotional text stays blocked", () => {
    const r = sufficiency("Our innovative, revolutionary and unique company is the leader. Join the best opportunity today and transform your life.", "Exciting news from a leading brand", []);
    expect(r.ok).toBe(false);
  });
  it("financial result without figures is blocked", () => {
    const r = sufficiency("Telecom Plus plc reported its half-year results, and said trading was in line with expectations, according to the company in London, United Kingdom.", "Telecom Plus Reports H1 Results", ["Telecom Plus"]);
    expect(r.ok).toBe(false);
    expect(r.reasons).toContain("financial result without period and figure");
  });
});
import { isLowRiskSecondary } from "./brief";
import { fastTrackEligible } from "./autopublish";
describe("low-risk secondary policy", () => {
  it("launch/partnership allowed; health, results stay in review", () => {
    expect(isLowRiskSecondary("launch", "Mary Kay launches K-Beauty Texture Edit skincare collection")).toBe(true);
    expect(isLowRiskSecondary("partnership", "USANA partners with University of Utah")).toBe(true);
    expect(isLowRiskSecondary("expansion", "New U Life expands hormone health platform")).toBe(false);
    expect(isLowRiskSecondary("results", "Zinzino Q3 sales")).toBe(false);
  });
  it("fast track for verified tier D media only when low risk", () => {
    const p = { tier: "tier_d", verification_status: "verified", source_type: "media" };
    expect(fastTrackEligible(p, true, true)).toBe(true);
    expect(fastTrackEligible(p, true, false)).toBe(false);
    expect(fastTrackEligible({ ...p, verification_status: "unverified" }, true, true)).toBe(false);
  });
});
