import { describe, expect, it } from "vitest";
import { legacySectionPath } from "./flask-links";

describe("legacy archive addresses", () => {
  it("preserves company and person slugs", () => {
    expect(legacySectionPath("/companies/amway")).toBe("/en/companies/amway");
    expect(legacySectionPath("/people/ryan-napierski")).toBe("/en/people/ryan-napierski");
  });
  it("keeps search input", () => {
    expect(legacySectionPath("/search", "?q=Amway")).toBe("/en/search?q=Amway");
  });
  it("sends the old panel to the protected monitoring page", () => {
    expect(legacySectionPath("/panel")).toBe("/admin/monitoring");
    expect(legacySectionPath("/panel/ejecutar")).toBeNull();
  });
  it("does not expose imported files or invent a ranking detail", () => {
    expect(legacySectionPath("/data/images/example.jpg")).toBeNull();
    expect(legacySectionPath("/rankings/1")).toBe("/en/rankings");
    expect(legacySectionPath("/unknown")).toBeNull();
  });
});