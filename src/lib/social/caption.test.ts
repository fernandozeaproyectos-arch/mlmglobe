import { describe, expect, it } from "vitest";
import { buildCaption, normalizeCaption, tagOf } from "./caption";

describe("social caption", () => {
  it("uses article data and always ends with exactly 5 hashtags", () => {
    const r = buildCaption({ lang: "es", title: "Título", dek: "Resumen", url: "https://mlmglobe.com/es/noticias/x", topics: ["Regulación y cumplimiento"] });
    expect(r.caption).toContain("Título\n\nResumen\n\nLee la nota completa: mlmglobe.com/es/noticias/x");
    expect(r.hashtags).toEqual(["MLMGlobe", "DirectSelling", "RegulacionYCumplimiento", "NetworkMarketing", "MLM"]);
    expect(r.caption.match(/#\w+/g)).toHaveLength(5);
  });
  it("rejects de/fr, dedupes tags and caps at 5", () => {
    expect(() => buildCaption({ lang: "de", title: "a", dek: null, url: "u", topics: [] })).toThrow();
    expect(tagOf("Company News")).toBe("CompanyNews");
    expect(buildCaption({ lang: "en", title: "a", dek: null, url: "u", topics: ["mlm globe"] }).hashtags).toHaveLength(5);
    expect(buildCaption({ lang: "en", title: "a", dek: null, url: "u", topics: ["A", "B", "C", "D", "E"] }).hashtags).toEqual(["MLMGlobe", "DirectSelling", "A", "B", "C"]);
  });
  it("fixes older saved captions to exactly 5 hashtags", () => {
    const out = normalizeCaption("Title\n\nRead: mlmglobe.com/x\n\n#MLMGlobe #DirectSelling");
    expect(out.match(/#\w+/g)).toHaveLength(5);
    expect(out.startsWith("Title\n\nRead: mlmglobe.com/x\n\n")).toBe(true);
  });
});
