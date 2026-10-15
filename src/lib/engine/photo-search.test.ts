import { describe, it, expect, vi, afterEach } from "vitest";
import { photoMatchesQuery, openverseQueries } from "./photo-search";
import { findCommons, stockCover } from "./photo.server";

afterEach(() => vi.unstubAllGlobals());
describe("future cover search", () => {
  it("rejects an unrelated result even if returned by the provider", () => {
    expect(photoMatchesQuery("Mountain lake and forest", "meeting room tables")).toBe(false);
    expect(photoMatchesQuery("Meeting room, table and paper board", "meeting room tables")).toBe(true);
  });
  it("requires the topic rather than just interior or modern", () => {
    expect(photoMatchesQuery("Modern hotel interior", "modern business office interior")).toBe(false);
    expect(photoMatchesQuery("Office desks and chairs", "modern business office interior")).toBe(true);
  });
  it("rejects an identified headquarters despite a matching room topic", () => {
    expect(photoMatchesQuery("NOIRLab HQ Conference Room", "meeting room")).toBe(false);
  });
  it("Openverse reaches a generic alternative after geographic queries", () => {
    expect(openverseQueries(["Monterrey skyline", "Monterrey cityscape", "Monterrey panorama", "meeting room", "office desks", "office interior"])).toEqual(["Monterrey skyline", "meeting room", "office interior"]);
  });
  it("a failed Commons search never prevents the next query", async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error("source unavailable")).mockResolvedValue(new Response(JSON.stringify({ query: { pages: {} } })));
    vi.stubGlobal("fetch", fetcher);
    expect(await findCommons(["meeting room", "office desks"], async () => false)).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("new news exhausts both sources without assigning unrelated or unlicensed photos", async () => {
    const requests: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
      requests.push(url.toString());
      return new Response(JSON.stringify({ query: { pages: {} }, results: [] }));
    }));
    expect(await stockCover({}, "leadership", "Company earns best workplace award", "Employees work in offices")).toBeNull();
    expect(requests.some(r => r.includes("commons.wikimedia.org"))).toBe(true);
    expect(requests.some(r => r.includes("api.openverse.org"))).toBe(true);
  });
});