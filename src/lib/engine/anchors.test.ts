import { describe, it, expect } from "vitest";
import { visualAnchors, anchorQueries } from "./anchors";
import { contextConflict, altTexts, commonsRow, type CommonsPick } from "./photo.server";
import { coverFor, CATEGORY_COVERS } from "./brief";

const OM = visualAnchors("One More International adds Monterrey Business Development Center in Mexico", "The center is located in Monterrey, Nuevo León, Mexico.", "One More International");
const AHC = visualAnchors("Amway names George Aquino to lead 16-hotel AHC portfolio in Michigan", "Amway Hotel Corporation, based in Grand Rapids, Michigan, operates hotels.");

describe("visual anchors photo search", () => {
  it("finds a confirmed city and searches it", () => {
    expect(OM.city).toBe("Monterrey");
    expect(AHC.city).toBe("Grand Rapids");
    expect(anchorQueries(AHC, []).queries).toContain("Grand Rapids Michigan skyline");
  });
  it("combines location + sector", () => {
    expect(OM.sector).toBe("business");
    expect(anchorQueries(OM, []).queries[0]).toBe("Monterrey Nuevo León business district");
    expect(anchorQueries(AHC, []).queries).not.toContain("Michigan skyline");
  });
  it("never invents a city that is not in the text", () =>
    expect(visualAnchors("USANA partners with athletics program", "The program supports student athletes.").city).toBeUndefined());
  it("accepts a panorama of the correct location", () =>
    expect(contextConflict("File:Grand Rapids skyline from the river.jpg. Skylines of Grand Rapids, Michigan", "Grand Rapids Michigan skyline")).toBe(false));
  it("rejects an identifiable unrelated hotel", () =>
    expect(contextConflict("File:Lobby of the Roosevelt Hotel, New Orleans.jpg", "hotel reception desk")).toBe(true));
  it("rejects a different school, university or company", () => {
    expect(contextConflict("Track at University of Oregon", "running track lanes")).toBe(true);
    expect(contextConflict("Acme Corp headquarters lobby", "modern business office interior")).toBe(true);
  });
  it("rejects an incompatible city", () =>
    expect(contextConflict("File:Skyline of Guadalajara.jpg. Skylines of Guadalajara", "Monterrey Nuevo León skyline")).toBe(true));
  it("accepts a generic unbranded themed photo", () =>
    expect(contextConflict("Desk office. desk. office. chair", "modern business office interior")).toBe(false));
  it("falls back to the category cover when no safe photo exists", () =>
    expect(coverFor("expansion")).toBe(CATEGORY_COVERS.expansion));
  it("one shared image row with localized location alt text for EN/ES/PT", () => {
    expect(altTexts("q", "Monterrey, Nuevo León")).toEqual({ alt_en: "Illustrative image of Monterrey, Nuevo León", alt_es: "Imagen ilustrativa de Monterrey, Nuevo León", alt_pt: "Imagem ilustrativa de Monterrey, Nuevo León" });
    const row = commonsRow({ author: "A", authorUrl: "", page: "p", licenseUrl: "l", license: "CC0" } as CommonsPick, "x/article.jpg", "image/jpeg", 1200, 630, "s", "Monterrey");
    expect([row.caption_en, row.caption_es, row.caption_pt].every((c) => c === "wm||p|l|1||Monterrey")).toBe(true);
  });
});
