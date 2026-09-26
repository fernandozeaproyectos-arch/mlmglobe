import { describe, expect, it } from "vitest";
import { canonicalUrl, fingerprint, isFeed, pageChange, parseFeed, relevance, suggestEntities, toDetection } from "./pipeline";
import { SYSTEM_PROMPT, buildPrompt, draftHtml, groundDraft, parseDraftJson, unsupportedClaims, entitySupported } from "./grounding";

const RSS = `<?xml version="1.0"?><rss><channel>
<item><title>Amway launches in Peru</title><link>https://www.example.com/a?utm_source=x#top</link><pubDate>Tue, 22 Sep 2026 10:00:00 GMT</pubDate><description><![CDATA[<p>Amway said the direct selling launch in Peru starts today.</p>]]></description></item>
<item><title></title><link>https://example.com/empty</link></item>
<item><title>Bad link</title><link>javascript:alert(1)</link></item></channel></rss>`;
const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Entry</title><link href="https://ex.org/e"/><updated>2026-09-01</updated><summary>s</summary></entry></feed>`;
const cos = [{ id: "c1", legal_name: "Amway Corp", trade_name: "Amway" }, { id: "c2", legal_name: "Herbalife Ltd", trade_name: "Herbalife" }];
const doms = [{ company_id: "c2", normalized_domain: "herbalife.com", status: "verified" }, { company_id: "c1", normalized_domain: "old.com", status: "rejected" }];
const ctry = [{ id: "pe", iso_code: "PE", name_en: "Peru", name_es: "Perú" }, { id: "mx", iso_code: "MX", name_en: "Mexico", name_es: "México" }];

describe("feed ingestion", () => {
  it("parses RSS, cleans HTML, drops empty titles and non-http links", () => {
    const items = parseFeed(RSS);
    expect(items).toHaveLength(1);
    expect(items[0]!.text).toBe("Amway said the direct selling launch in Peru starts today.");
    expect(items[0]!.published).toContain("2026");
  });
  it("parses Atom href links", () => expect(parseFeed(ATOM)[0]!.url).toBe("https://ex.org/e"));
  it("detects feeds by type or body", () => {
    expect(isFeed("application/rss+xml", "")).toBe(true);
    expect(isFeed("text/plain", RSS)).toBe(true);
    expect(isFeed("text/html", "<html><body>rss</body></html>")).toBe(false);
  });
});

describe("web page change detection", () => {
  const html = "<html><title>Newsroom</title><body>Hello</body></html>";
  it("first run only stores a baseline", () => { const r = pageChange(html, "https://x.com", null); expect(r.items).toHaveLength(0); expect(r.hash).toHaveLength(64); });
  it("unchanged page yields nothing", () => { const h = pageChange(html, "https://x.com", null).hash; expect(pageChange(html, "https://x.com", h).items).toHaveLength(0); });
  it("changed page yields one item", () => { const h = pageChange(html, "https://x.com", null).hash; const r = pageChange(html.replace("Hello", "Bye"), "https://x.com", h); expect(r.items[0]!.title).toBe("Page changed: Newsroom"); });
});

describe("dedup keys", () => {
  it("canonicalizes tracking params, www, hash and trailing slash", () => expect(canonicalUrl("https://WWW.Ex.com/a/?utm_medium=1&id=2#x")).toBe("https://ex.com/a?id=2"));
  it("rejects non-http", () => expect(canonicalUrl("ftp://a.b")).toBeNull());
  it("same story → same fingerprint despite tracking/case/accents", () => expect(fingerprint("https://ex.com/a?utm_source=z", "Lanzamiento en Perú")).toBe(fingerprint("https://www.ex.com/a", "lanzamiento en peru")));
  it("different URL → different fingerprint", () => expect(fingerprint("https://ex.com/b", "T")).not.toBe(fingerprint("https://ex.com/a", "T")));
});

describe("relevance and entity suggestions", () => {
  const it1 = { title: "Amway launches in Peru", url: "https://news.com/x", text: "A direct selling launch." };
  it("scores keywords and companies with explanation", () => {
    const r = relevance(it1, ["Amway"]);
    expect(r.score).toBe(12 * 2 + 30); expect(r.label).toBe("relevant"); expect(r.explanation).toMatch(/companies: Amway/);
  });
  it("low relevance is labelled low, not dropped", () => { const r = relevance({ title: "Weather today", url: "https://x.com", text: "sunny" }, ["Amway"]); expect(r.score).toBe(0); expect(r.label).toBe("low"); });
  it("ignores the source's own name as a keyword", () => { expect(relevance({ title: "FTC withdraws statement", url: "https://ftc.gov/x", text: "" }, [], "FTC").score).toBe(0); expect(relevance({ title: "FTC sues pyramid scheme", url: "https://ftc.gov/x", text: "" }, [], "FTC").score).toBe(12); });
  it("does not match substrings of other words", () => expect(relevance({ title: "Summlmit", url: "https://x", text: "" }, []).score).toBe(0));
  it("suggests companies by name and by verified domain, never by rejected domain", () => {
    const e = suggestEntities(it1, cos, doms, ctry);
    expect(e.companies.map((c) => c.id)).toEqual(["c1"]);
    expect(suggestEntities({ title: "Q3 results", url: "https://ir.herbalife.com/r", text: "" }, cos, doms, ctry).companies).toEqual([{ id: "c2", name: "Herbalife", why: "domain" }]);
    expect(suggestEntities({ title: "News", url: "https://old.com/r", text: "" }, cos, doms, ctry).companies).toEqual([]);
  });
  it("suggests countries in English or Spanish", () => {
    expect(suggestEntities(it1, cos, doms, ctry).countries.map((c) => c.iso)).toEqual(["PE"]);
    expect(suggestEntities({ title: "Venta directa en México", url: "https://x.mx", text: "" }, cos, doms, ctry).countries.map((c) => c.iso)).toEqual(["MX"]);
  });
  it("builds a signal row with single-match ids and channel", () => {
    const d = toDetection({ ...it1, published: "2026-09-22T10:00:00Z" }, cos, doms, ctry, "n8n")!;
    expect(d.company_id).toBe("c1"); expect(d.country_id).toBe("pe"); expect(d.channel).toBe("n8n"); expect(d.observed_at).toBe("2026-09-22T10:00:00.000Z");
    expect(toDetection({ title: "x", url: "notaurl", text: "" }, cos, doms, ctry, "monitor")).toBeNull();
  });
});

describe("AI grounding and hallucination safeguards", () => {
  const source = "Amway announced on 22 September that it will enter Peru. CEO Michael Nelson said \"we are excited to serve Peru\". Sales grew 12% in 2025.";
  it("prompt forbids invention and carries only source material, language", () => {
    expect(SYSTEM_PROMPT).toMatch(/never invent quotations/i); expect(SYSTEM_PROMPT).toMatch(/open_questions/);
    const p = buildPrompt({ language: "es", publication: "Pub", url: "https://u", headline: "H", text: source });
    expect(p).toContain("Language: Spanish"); expect(p).toContain(source); expect(p).toMatch(/ONLY allowed facts/);
  });
  it("accepts supported quotes, figures and names", () => expect(unsupportedClaims('Michael Nelson said "we are excited to serve Peru" and sales grew 12%.', source)).toEqual([]));
  it("flags invented quotes, figures and names", () => {
    const bad = unsupportedClaims('Jane Doe said "this is a record year" as revenue hit 40% in 2024.', source);
    expect(bad.some((b) => b.startsWith("quote"))).toBe(true);
    expect(bad).toContain("figure: 40%"); expect(bad).toContain("figure: 2024"); expect(bad).toContain("name: Jane Doe");
  });
  it("moves unsupported paragraphs to 'To verify'", () => {
    const g = groundDraft({ title: "Amway enters Peru", dek: "", body_paragraphs: ["Amway will enter Peru, according to the company.", "Revenue reached 999 million."], seo_title: "s", seo_description: "d", open_questions: ["Launch date?"] }, source);
    expect(g.body_paragraphs).toEqual(["Amway will enter Peru, according to the company."]); expect(g.removed).toBe(1);
    expect(g.open_questions[0]).toBe("Launch date?"); expect(g.open_questions[1]).toMatch(/999/);
  });
  it("renders escaped HTML with the language-specific verify section", () => {
    expect(draftHtml({ body_paragraphs: ["<b>x</b>"], open_questions: ["q"] }, "es")).toBe("<p>&lt;b&gt;x&lt;/b&gt;</p><h2>Pendiente de verificar</h2><ul><li>q</li></ul>");
    expect(draftHtml({ body_paragraphs: [], open_questions: [] }, "en")).toMatch(/No verifiable text/);
  });
  it("parses model JSON and rejects incomplete output", () => {
    expect(parseDraftJson('noise {"title":"T","body_paragraphs":["a"]} tail').seo_title).toBe("");
    expect(() => parseDraftJson("no json")).toThrow(); expect(() => parseDraftJson('{"x":1}')).toThrow();
  });
});

describe("entity verification precision", () => {
  const ftc = "Proposed order will require Amway and two of its affiliates to pay $225 million, the largest monetary recovery ever collected from an MLM in an FTC action. Amway Corp., one of the largest multilevel marketing companies in the U.S., and two of its affiliates—World Wide Group, L.L.C. (WWG) and Leadership Team Development Inc. FTC";
  it("ignores ordinary headline capitalisation", () => expect(unsupportedClaims("FTC Says Proposed Order Would Require $225 Million Payment From Amway and Affiliates", ftc)).toEqual([]));
  it("treats U.S. and United States as the same", () => {
    expect(unsupportedClaims("The FTC describes Amway as one of the largest multilevel marketing companies in the United States.", ftc)).toEqual([]);
    expect(entitySupported("U.K.", "Sales in the United Kingdom")).toBe(true); expect(entitySupported("European Union", "EU rules")).toBe(true);
  });
  it("accepts an acronym expansion established by the source", () => expect(entitySupported("Federal Trade Commission", ftc)).toBe(true));
  it("normalises hyphens, punctuation, case and plurals", () => {
    expect(entitySupported("World-Wide Group LLC", ftc)).toBe(true);
    expect(entitySupported("Leadership Team Developments", ftc)).toBe(true);
  });
  it("still flags invented people, organisations and places", () => {
    const bad = unsupportedClaims("Herbalife Nutrition and CEO Jane Doe met regulators in Buenos Aires.", ftc);
    expect(bad).toContain("name: Herbalife Nutrition"); expect(bad).toContain("name: Jane Doe"); expect(bad).toContain("name: Buenos Aires");
  });
  it("does not treat an unrelated acronym as support", () => expect(entitySupported("Securities Exchange Commission", ftc)).toBe(false));
});

import { unsupportedClaims as uc2 } from "./grounding";
describe("scaled amounts", () => {
  it("$154,700,000 supports $154.7 million; unrelated scaled figures still flagged", () => {
    const src = "Amway Corp. is ordered to pay to the Commission $154,700,000 and WWG $39,780,000.";
    expect(uc2("Amway would pay $154.7 million and WWG $39.78 million.", src)).toEqual([]);
    expect(uc2("Amway would pay $155.7 million.", src)).toContain("figure: 155.7");
  });
});
