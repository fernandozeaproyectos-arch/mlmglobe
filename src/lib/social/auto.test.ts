import { describe, it, expect } from "vitest";
import { socialImagePath } from "./instagram.server";

const FB = "a1b2c3d4-0000-4000-8000-000000000208";
describe("automatic Instagram image", () => {
  it("uses the story's own JPEG photo when the shape fits Instagram", () =>
    expect(socialImagePath({ id: "x", variants: { social: { path: "x/article.jpg", width: 1200, height: 800 } } }, FB)).toBe("x/article.jpg"));
  it("uses the JPEG copy of a category cover (stored as WebP)", () =>
    expect(socialImagePath({ id: "a1b2c3d4-0000-4000-8000-000000000202", variants: { social: { path: "a/article.webp", width: 1200, height: 630 } } }, FB)).toBe("social/a1b2c3d4-0000-4000-8000-000000000202.jpg"));
  it("falls back to the general cover for other WebP images or missing photos", () => {
    expect(socialImagePath({ id: "y", variants: { social: { path: "y/social.webp", width: 1200, height: 630 } } }, FB)).toBe(`social/${FB}.jpg`);
    expect(socialImagePath(null, FB)).toBe(`social/${FB}.jpg`);
  });
});
