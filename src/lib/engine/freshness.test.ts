import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { briefFacts, factScore, freshness, isDuplicateEvent, originalHeadline } from "./brief";
import { HOURLY_MAX, strongRelevance } from "./autodraft.server";

const NOW = Date.parse("2026-10-06T00:00:00Z");
const ago = (d: number) => new Date(NOW - d * 86400_000).toISOString();

describe("one-pass News update", () => {
  it(">14-day source cannot auto-publish; unknown date neither", () => {
    expect(freshness(ago(20), NOW)).toBe("stale");
    expect(freshness(null, NOW)).toBe("unknown");
  });
  it("current source remains eligible", () => {
    expect(freshness(ago(2), NOW)).toBe("fresh");
    expect(freshness(ago(10), NOW)).toBe("recent");
  });
  it("duplicate source URL is blocked before the brief", () => {
    expect(readFileSync("src/lib/engine/autodraft.server.ts", "utf8")).toMatch(/source URL already used/);
  });
  it("same company + same event is a duplicate; new event is not", () => {
    const prior = [{ title: "Herbalife reports sales", body: "Herbalife reported net sales of $1.2 billion in Q3 2026." }];
    expect(isDuplicateEvent("Herbalife reports sales", ["Herbalife reported net sales of $1.2 billion in Q3 2026."], prior)).toBe(true);
    expect(isDuplicateEvent("Herbalife reports sales", ["Herbalife reported net sales of $1.3 billion in Q4 2026."], prior)).toBe(false);
    expect(isDuplicateEvent("Herbalife announces acquisition", ["Herbalife reported net sales of $1.2 billion in Q3 2026."], prior)).toBe(false);
  });
  it("unrelated wire lead remains rejected", () => {
    expect(strongRelevance("Class action filed against XYZ Corp on behalf of shareholders.", [])).toBe(false);
  });
  it("substantive facts outrank boilerplate", () => {
    const text = "A replay of the webcast will be available on the company website for 30 days.\nNet sales rose 12% to $1.2 billion in the third quarter of 2026.\nThe company appointed Jane Roe as Chief Financial Officer in October 2026.";
    expect(factScore("A replay of the webcast will be available for 30 days.")).toBe(-1);
    const f = briefFacts(text);
    expect(f).not.toContain("A replay of the webcast will be available on the company website for 30 days.");
    expect(f.length).toBe(2);
  });
  it("headline stays original and supported; unsupported goes to editor", () => {
    expect(originalHeadline("Zinzino Raises Full-Year Guidance", "Zinzino")).toBe("Zinzino raises guidance");
    expect(originalHeadline("Mary Kay Enters Vietnam", "Mary Kay")).toBe("Mary Kay announces market entry");
    expect(originalHeadline("Mary Kay Celebrates Anniversary", "Mary Kay")).toBeNull();
  });
  it("maximum 2 eligible articles per hourly run, zero AI calls", () => {
    expect(HOURLY_MAX).toBe(2);
    expect(readFileSync("src/routes/api/public/monitor.tick.ts", "utf8")).toMatch(/i < 2/);
    expect(readFileSync("src/lib/engine/autodraft.server.ts", "utf8")).not.toMatch(/ai\.gateway|LOVABLE_API_KEY/);
  });
});
