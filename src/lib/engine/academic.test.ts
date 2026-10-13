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
