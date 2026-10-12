import { describe, it, expect } from "vitest";
import { isLowRiskSecondary } from "./brief";
import { withoutCorporateEarnings } from "./autopublish";
describe("earned", () => {
  it("academic earned is not income", () => expect(withoutCorporateEarnings("He earned his Ph.D. in 2010")).not.toMatch(/earn/i));
  it("money earned stays", () => expect(withoutCorporateEarnings("Distributors earned $5,000")).toMatch(/earned/));
});
