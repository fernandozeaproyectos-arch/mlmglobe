import { describe, expect, it } from "vitest";
import { renderNewsSitemap, type NewsSitemapArticle } from "./news-sitemap";

const now = Date.parse("2026-12-22T12:00:00Z");
const article = (over: Partial<NewsSitemapArticle> = {}): NewsSitemapArticle => ({
  article_language: "es",
  slug: "nota",
  title: "Nota",
  published_at: "2026-12-22T10:00:00Z",
  ...over,
});
const render = (list: NewsSitemapArticle[]) => renderNewsSitemap(list, "https://mlmglobe.com", now);

describe("renderNewsSitemap", () => {
  it("uses each edition's URL and language", () => {
    const xml = render([
      article({ article_language: "en" }),
      article(),
      article({ article_language: "pt" }),
    ]);
    expect(xml).toContain("<loc>https://mlmglobe.com/en/news/nota</loc>");
    expect(xml).toContain("<loc>https://mlmglobe.com/es/noticias/nota</loc>");
    expect(xml).toContain("<loc>https://mlmglobe.com/pt/noticias/nota</loc>");
    for (const l of ["en", "es", "pt"])
      expect(xml).toContain(`<news:language>${l}</news:language>`);
    expect(xml).toContain(
      "<news:publication_date>2026-12-22T10:00:00.000Z</news:publication_date>",
    );
  });

  it("drops articles outside the last 48 hours", () => {
    const xml = render([
      article({ slug: "limite", published_at: "2026-12-20T12:00:00Z" }),
      article({ slug: "vieja", published_at: "2026-12-20T11:59:59Z" }),
      article({ slug: "futura", published_at: "2026-12-22T12:00:01Z" }),
    ]);
    expect(xml).toContain("/limite<");
    expect(xml).not.toContain("/vieja<");
    expect(xml).not.toContain("/futura<");
  });

  it("escapes titles and stays valid when empty", () => {
    expect(render([article({ title: `A & B <"'>\u0001` })])).toContain(
      "<news:title>A &amp; B &lt;&quot;&apos;&gt;</news:title>",
    );
    expect(render([])).toMatch(/<urlset [^>]+>\n<\/urlset>/);
  });

  it("caps the file at 1,000 articles", () => {
    expect(render(Array.from({ length: 1001 }, () => article())).match(/<url>/g)).toHaveLength(
      1000,
    );
  });
});
