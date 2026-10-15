import { describe, it, expect } from "vitest";
import { visualAnchors, anchorQueries } from "./anchors";

describe("workplace photo recovery", () => {
  it("searches workplace interiors before the generic leadership facade", () => {
    const anchors = visualAnchors("Atomy Takes Top Position on Best Workplaces in Asia List", "");
    expect(anchors.sector).toBe("business");
    expect(anchorQueries(anchors, ["office building facade"]).queries).toEqual([
      "modern business office interior", "meeting room", "office building facade",
    ]);
  });
  it("uses the article body to identify the workplace activity", () => {
    expect(visualAnchors("Company receives an award", "The award recognizes its employees and workplace.").sector).toBe("business");
  });
});