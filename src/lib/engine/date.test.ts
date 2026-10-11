import { describe, expect, it } from "vitest";
import { pickPublished, urlDate } from "./evidence";

const NOW = Date.parse("2026-10-10T23:00:00Z");
const U = "https://example.com/news/item";
describe("publication date detection", () => {
  it("json_ld", () => expect(pickPublished(`<script>{"datePublished":"2026-10-07T10:00:00Z"}</script>`, U, NOW)).toMatchObject({ source: "json_ld", date: "2026-10-07T10:00:00.000Z" }));
  it("open_graph", () => expect(pickPublished(`<meta property="article:published_time" content="2026-10-06T00:00:00Z">`, U, NOW).source).toBe("open_graph"));
  it("html_time", () => expect(pickPublished(`<time datetime="2026-10-08">Oct 8</time>`, U, NOW).source).toBe("html_time"));
  it("visible_text", () => expect(pickPublished(`<p>Posted October 7, 2026</p>`, U, NOW)).toMatchObject({ source: "visible_text", date: "2026-10-07T00:00:00.000Z" }));
  it("canonical_url (Direct Selling News)", () => {
    expect(pickPublished(`<p>no date</p>`, "https://directsellingnews.com/2026/10/07/mary-kay-launches-k-beauty-texture-edit", NOW)).toMatchObject({ source: "canonical_url", date: "2026-10-07T00:00:00.000Z" });
    expect(urlDate("https://directsellingnews.com/2026/10/08/telecom-plus-reports-h1-results", NOW)).toBe("2026-10-08T00:00:00.000Z");
  });
  it("rejects invalid and future URL dates", () => {
    expect(urlDate("https://x.com/2026/02/30/a", NOW)).toBeNull();
    expect(urlDate("https://x.com/2026/12/01/a", NOW)).toBeNull();
  });
  it("flags conflicting trusted dates", () => expect(pickPublished(`<meta property="article:published_time" content="2026-09-01T00:00:00Z">`, "https://x.com/2026/10/07/a", NOW).conflict).toBe(true));
});
describe("homepage canonical (Direct Selling News)", () => {
  it("falls back to the downloaded article URL", () =>
    expect(pickPublished("<p>x</p>", "https://directsellingnews.com", Date.parse("2026-10-11T00:00:00Z"), "https://directsellingnews.com/2026/10/08/telecom-plus-reports-h1-results")).toMatchObject({ source: "canonical_url", date: "2026-10-08T00:00:00.000Z" }));
});
