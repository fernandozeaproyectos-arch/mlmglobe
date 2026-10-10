import { describe, expect, it } from "vitest";
import { articleSourceNames } from "./article-attribution";

describe("attached source attribution", () => {
  it("does not invent a corporate source when only Direct Selling News was used", () => {
    expect(articleSourceNames([{ publication_name: "Direct Selling News" }])).toEqual(["Direct Selling News"]);
  });
  it("includes the corporate issuer only when attached as a source", () => {
    expect(articleSourceNames([{ publication_name: "Direct Selling News" }, { publication_name: "Mary Kay" }])).toEqual(["Direct Selling News", "Mary Kay"]);
  });
  it("deduplicates publications and omits missing names", () => {
    expect(articleSourceNames([{ publication_name: "Direct Selling News" }, { publication_name: " direct selling news " }, { publication_name: null }])).toEqual(["Direct Selling News"]);
    expect(articleSourceNames([])).toEqual([]);
  });
});