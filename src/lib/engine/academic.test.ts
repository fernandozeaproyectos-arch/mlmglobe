import { describe, it, expect } from "vitest";
import { withoutCorporateEarnings } from "./autopublish";
describe("earned", () => {
  it("academic earned is not income", () => expect(withoutCorporateEarnings("He earned his Ph.D. in 2010")).not.toMatch(/earn/i));
  it("money earned stays", () => expect(withoutCorporateEarnings("Distributors earned $5,000")).toMatch(/earned/));
});
import { coverFor, CATEGORY_COVERS } from "./brief";
describe("covers", () => {
  it("launch uses product cover", () => expect(coverFor("launch")).toBe(CATEGORY_COVERS.product));
  it("legal uses regulation cover", () => expect(coverFor("legal")).toBe(CATEGORY_COVERS.regulation));
  it("other uses industry cover", () => expect(coverFor("other")).toBe(CATEGORY_COVERS.industry));
});
import { unsupportedClaims } from "./grounding";
describe("grounding punctuation", () => {
  it("sentence end splits names", () => expect(unsupportedClaims("They work with the USANA Foundation. According to the report, it grows.", "together with the USANA Foundation and the report")).toEqual([]));
  it("quote closing period vs comma", () => expect(unsupportedClaims('She called it "a big change for our team."', "“it is a big change for our team,” said she")).toEqual([]));
  it("unsupported quote still flagged", () => expect(unsupportedClaims('She said "a total revolution in sports."', "it is a big change for our team")).not.toEqual([]));
});
describe("country translation", () => {
  it("Estados Unidos supported by the US", () => expect(unsupportedClaims("La empresa opera en Estados Unidos y México.", "entrepreneurs in both Mexico and the US and México")).toEqual([]));
  it("Estados Unidos without US in source is flagged", () => expect(unsupportedClaims("La empresa opera en Estados Unidos.", "entrepreneurs in Mexico")).not.toEqual([]));
});
