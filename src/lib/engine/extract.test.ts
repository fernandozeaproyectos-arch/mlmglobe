import { describe, expect, it } from "vitest";
import { extractHtml, lostArticlePath, titleMatches, wwwVariant } from "./evidence";
import { briefFacts } from "./brief";

const URL_A = "https://www.directsellingnews.com/2026/10/07/mary-kay-launches-k-beauty-texture-edit/";
const HEAD = "Mary Kay Launches K-Beauty Texture Edit";
const page = (canonical: string) => `<html><head><link rel="canonical" href="${canonical}"/><title>${HEAD}</title></head><body>
<nav><a href="/">Home</a> Daily News Subscribe</nav>
<main><article><h1>${HEAD}</h1><p>BY DSN Staff Writer | October 07, 2026</p>
<p>Mary Kay Inc. announced the debut of the K-Beauty Texture Edit, a special-edition skincare collection featuring three Korea-made products, launched in October 2026.</p>
<p>The collection includes the Melt-In Cleansing Balm, Snail Gel Face Patches and a Collagen Moisturizing Gel, priced from $24 in 2026, the company said.</p>
<p>“The K-Beauty Texture Edit brings that spirit to life,” said Dr. Lucy Gildea, Mary Kay Inc. Chief Brand and Scientific Officer.</p>
</article><aside class="related"><h3>Related</h3><p>Zinzino Reports Q3 2026 Preliminary Sales Results Read more</p></aside></main><footer>Cookie notice</footer></body></html>`;

describe("Direct Selling News article extraction", () => {
  it("a homepage canonical never replaces the article URL", () => {
    expect(extractHtml(page("https://www.directsellingnews.com/"), URL_A).canonical).toBe(URL_A);
    expect(lostArticlePath("https://directsellingnews.com/2026/10/07/mary-kay-launches-k-beauty-texture-edit", "https://www.directsellingnews.com/")).toBe(true);
    expect(lostArticlePath(URL_A.replace("www.", ""), URL_A)).toBe(false);
    expect(wwwVariant("https://directsellingnews.com/a/b")).toBe("https://www.directsellingnews.com/a/b");
  });
  it("extracts the body, not the headline list or related articles", () => {
    const ex = extractHtml(page(URL_A), URL_A);
    expect(ex.text).toContain("K-Beauty Texture Edit, a special-edition");
    expect(ex.text).not.toContain("Zinzino");
    expect(ex.text).not.toContain("Cookie notice");
  });
  it("page H1 must match the candidate", () => {
    expect(titleMatches(extractHtml(page(URL_A), URL_A).title, HEAD)).toBe(true);
    expect(titleMatches("Daily News", HEAD)).toBe(false);
  });
  it("sufficient article text reaches the AI queue (≥2 facts)", () => {
    expect(briefFacts(extractHtml(page(URL_A), URL_A).text, HEAD).length).toBeGreaterThanOrEqual(2);
  });
});
