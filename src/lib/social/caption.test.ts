import { describe, expect, it } from "vitest";
import { buildCaption, tagOf } from "./caption";

describe("social caption", () => {
  it("uses only article data", () => {
    const r = buildCaption({ lang: "es", title: "Título", dek: "Resumen", url: "https://mlmglobe.com/es/noticias/x", topics: ["Regulación y cumplimiento"] });
    expect(r.caption).toContain("Título\n\nResumen\n\nLee la nota completa: mlmglobe.com/es/noticias/x");
    expect(r.hashtags).toEqual(["MLMGlobe", "DirectSelling", "RegulacionYCumplimiento"]);
  });
  it("rejects de/fr and dedupes tags", () => {
    expect(() => buildCaption({ lang: "de", title: "a", dek: null, url: "u", topics: [] })).toThrow();
    expect(tagOf("Company News")).toBe("CompanyNews");
    expect(buildCaption({ lang: "en", title: "a", dek: null, url: "u", topics: ["mlm globe"] }).hashtags).toEqual(["MLMGlobe", "DirectSelling"]);
  });
});
