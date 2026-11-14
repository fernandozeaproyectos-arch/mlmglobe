import { createElement } from "react";
import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ArticleCover } from "./ArticleCover";

it("requests the original cover even before an image is assigned to the article", () => {
  const html = renderToStaticMarkup(createElement(ArticleCover, { lang: "en", slug: "real-news", imagePath: null, alt: "Original news photo" }));
  expect(html).toContain('/api/public/cover/en/real-news?v=');
  expect(html).toContain('<img');
});
it("changes the cover URL when the stored file changes", () => {
  const before = renderToStaticMarkup(createElement(ArticleCover, { lang: "en", slug: "real-news", imagePath: "old.jpg" }));
  const after = renderToStaticMarkup(createElement(ArticleCover, { lang: "en", slug: "real-news", imagePath: "new.jpg" }));
  expect(after).not.toBe(before);
});
