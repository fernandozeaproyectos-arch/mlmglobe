import { describe, expect, it } from "vitest";
import { importedBody, importedLanguageReady, importedSlug } from "./flask-records";

describe("Flask archive adaptation", () => {
  it("never publishes English fallback as Spanish or Portuguese", () => {
    for (const language of ["es", "pt"]) expect(importedLanguageReady(language, "Amway Named a Michigan Top Workplace", '["English paragraph"]', "Amway Named a Michigan Top Workplace", '["English paragraph"]')).toBe(false);
  });
  it("preserves the original English URL convention and numeric ID", () => {
    expect(importedSlug("Amway Named a Michigan Top Workplace", 1)).toBe("amway-named-a-michigan-top-workplace-1");
  });
  it("imports paragraph text without executable markup", () => {
    expect(importedBody('["<script>alert(1)</script>"]')).toBe("<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
  });
  it("does not mark an empty body usable", () => {
    expect(importedLanguageReady("en", "News", "[]", "News", "[]")).toBe(false);
  });
});