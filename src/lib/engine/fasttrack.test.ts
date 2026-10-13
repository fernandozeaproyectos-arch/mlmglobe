import { describe, expect, it } from "vitest";
import { autoVerificationProblems, fastTrackEligible } from "./autopublish";
import { isGenericName, relevance } from "./pipeline";

const ev = "Mary Kay announced today that Brazil is a flagship market for the company. ".repeat(6);
const body = `<p>Mary Kay announced today that Brazil is a flagship market for the company.</p><h2>To verify before publication</h2><ul><li>Exact launch date?</li></ul>`;
const base = { title: "Mary Kay names Brazil a flagship market", dek: null, bodyHtml: body, evidence: ev, primaryTier: "tier_b", primaryVerified: true, enhanced: false };

describe("fast track", () => {
  it("only verified first-party top-tier sources with the full article qualify", () => {
    expect(fastTrackEligible({ tier: "tier_b", verification_status: "verified", source_type: "newsroom" }, true)).toBe(true);
    expect(fastTrackEligible({ tier: "tier_b", verification_status: "unverified", source_type: "newsroom" }, true)).toBe(false);
    expect(fastTrackEligible({ tier: "tier_d", verification_status: "verified", source_type: "press_release_service" }, true)).toBe(false);
    expect(fastTrackEligible({ tier: "tier_a", verification_status: "verified", source_type: "press_release_service" }, true)).toBe(false);
    expect(fastTrackEligible({ tier: "tier_b", verification_status: "verified", source_type: "newsroom" }, false)).toBe(false);
    expect(fastTrackEligible(null, true)).toBe(false);
  });
  it("open list blocks without fast track; resolved with it when the text is supported", () => {
    expect(autoVerificationProblems(base)).toContain("open_verification_items");
    expect(autoVerificationProblems({ ...base, fastTrack: true })).not.toContain("open_verification_items");
  });
  it("unverified source still blocks; sensitive claims go to editors", () => {
    expect(autoVerificationProblems({ ...base, fastTrack: true, primaryVerified: false })).toContain("primary_source_unverified");
    expect(autoVerificationProblems({ ...base, fastTrack: true, bodyHtml: "<p>Mary Kay said distributors earn more income.</p>" })).toContain("sensitive_claim_requires_editor");
  });
});

describe("generic company names", () => {
  it("one common word alone is not relevance; distinctive names still work", () => {
    expect(isGenericName("Smart")).toBe(true);
    expect(isGenericName("Mary Kay")).toBe(false);
    expect(relevance({ title: "Smart Company Award at Spain Water Summit", text: "", url: "" } as never, ["Smart"]).label).toBe("low");
    expect(relevance({ title: "Herbalife opens new market", text: "", url: "" } as never, ["Herbalife"]).explanation).toContain("Herbalife");
  });
});

import { normalizeQuarters as nq, unsupportedClaims as uc } from "./grounding";
import { autoVerificationProblems as avp } from "./autopublish";
describe("quarters and corporate earnings", () => {
  it("Q1-Q4 are complete tokens", () => {
    expect(nq("Q1 Q2 Q3 Q4")).toBe("first quarter second quarter third quarter fourth quarter");
    expect(uc("Herbalife reports Q3 2026 results.", "Herbalife will release its third quarter 2026 financial results.")).toEqual([]);
    expect(uc("Herbalife reports Q4 2026 results.", "Herbalife will release its third quarter 2026 financial results.").length).toBeGreaterThan(0);
  });
  const ev = "Herbalife will release its third quarter 2026 financial results and hold an earnings call. ".repeat(4);
  const base = { dek: null, evidence: ev, primaryTier: "tier_b", primaryVerified: true, enhanced: false, fastTrack: true };
  it("corporate earnings release is not a sensitive claim", () => {
    expect(avp({ ...base, title: "Herbalife Schedules Q3 2026 Earnings Release", bodyHtml: "<p>Herbalife will release its third quarter 2026 financial results.</p>" })).not.toContain("sensitive_claim_requires_editor");
  });
  it("distributor earnings still need an editor", () => {
    expect(avp({ ...base, title: "Herbalife distributors can earn more", bodyHtml: "<p>Herbalife distributors' earnings rose.</p>" })).toContain("sensitive_claim_requires_editor");
  });
});

describe("health word boundary", () => {
  const ev2 = "Acme is a health and wellness company. The product heals disease. Healing results. ".repeat(4);
  const b2 = { dek: null, evidence: ev2, primaryTier: "tier_b", primaryVerified: true, enhanced: false, fastTrack: true, title: "Acme update" };
  const sens = (t: string) => avp({ ...b2, bodyHtml: `<p>${t}</p>` }).includes("sensitive_claim_requires_editor");
  it("neutral health descriptions do not trigger", () => {
    expect(sens("Acme is a health and wellness company.")).toBe(false);
    expect(sens("Acme is in the health and wellness industry.")).toBe(false);
  });
  it("medical claims still trigger", () => {
    expect(sens("The product heals disease.")).toBe(true);
    expect(sens("Healing results.")).toBe(true);
    expect(sens("It cures and treats people.")).toBe(true);
  });
});

import { unsupportedClaims as ucq } from "./grounding";
describe("quarter from source date", () => {
  it("a dated October source supports Q4, not Q3", () => {
    const src = "Amway today announced that George Aquino has been named president, effective Oct. 12, 2026.";
    expect(ucq("Aquino to lead AHC in Q4 2026", src).filter((c) => c.includes("Q4"))).toEqual([]);
    expect(ucq("Aquino to lead AHC in Q3 2026", src).some((c) => c.includes("Q3"))).toBe(true);
  });
});

describe("multilingual equivalents", () => {
  const src = "GRAND RAPIDS, Mich., 10/12/2026 – Amway named George Aquino president, effective Oct. 12, 2026, with hotels in Michigan, Florida and the British Virgin Islands.";
  for (const t of ["Q4 2026", "fourth quarter of 2026", "cuarto trimestre de 2026", "quarto trimestre de 2026", "4º trimestre de 2026"])
    it(`${t} is supported by an October source date`, () => expect(ucq(`Aquino asume en el ${t}`, src)).toEqual([]));
  it("a quarter outside the source date is still flagged", () => expect(ucq("Aquino asume en el 3º trimestre de 2026", src).length).toBeGreaterThan(0));
  for (const p of ["Islas Vírgenes Británicas", "Ilhas Virgens Britânicas"])
    it(`${p} matches British Virgin Islands`, () => expect(ucq(`Hoteles en Michigan, Florida y las ${p}.`, src)).toEqual([]));
});
