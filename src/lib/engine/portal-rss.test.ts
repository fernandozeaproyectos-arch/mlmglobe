import { describe, expect, it } from "vitest";
import { parsePortalFeed, portalBody, portalDedupeKey, portalEditoriallyRelevant, portalLanguage, portalOnTopic, portalParagraphs, portalSafetyHold, PORTAL_INTERVAL_MINUTES } from "./portal-rss";

describe("uploaded portal RSS rules", () => {
  it("keeps the owner's thirty-minute interval", () => expect(PORTAL_INTERVAL_MINUTES).toBe(30));
  it("uses the uploaded portal sector filter", () => {
    expect(portalOnTopic("New skincare launch", "A beauty update")).toBe(false);
    expect(portalOnTopic("Mary Kay launches skincare", "A direct selling update")).toBe(true);
    expect(portalOnTopic("Railway opens", "Passenger trains start running")).toBe(false);
    expect(portalOnTopic("Navona Square opens", "Rome announces the reopening")).toBe(false);
    expect(portalOnTopic("Direct-selling association", "Industry update")).toBe(true);
    expect(portalOnTopic("QNET expands", "Company announcement", ["QNET"])).toBe(true);
  });
  it("retains full feed paragraphs rather than only a short summary", () => {
    const item = parsePortalFeed(`<rss><channel><language>en</language><item><title>Amway launches a program</title><link>https://example.com/news</link><description>Short</description><content:encoded><![CDATA[<p>Amway announced the program and its new team.</p><p>The launch starts with distributors in November.</p>]]></content:encoded></item></channel></rss>`)[0];
    expect(item?.paragraphs).toEqual(["Amway announced the program and its new team.", "The launch starts with distributors in November."]);
  });
  it("deduplicates the normalized URL or exact title", () => {
    expect(portalDedupeKey("https://www.example.com/story?utm_source=x", "AMWAY Launch")).toEqual(portalDedupeKey("https://example.com/story", "Amway Launch"));
    expect(portalDedupeKey("https://example.com/other", "Other launch")).not.toEqual(portalDedupeKey("https://example.com/story", "Amway Launch"));
  });
  it("does not label an English fallback Spanish or Portuguese", () => {
    expect(portalLanguage("The company announced its new program and the launch with distributors.", "es")).toBe("en");
    expect(portalLanguage("A empresa anunciou uma novidade com os distribuidores.", "en")).toBe("pt");
  });
  it("does not require an image for a valid feed item", () => {
    const item = parsePortalFeed(`<rss><item><title>Amway announces an event</title><link>https://example.com/event</link><description>The event starts with the company and its team.</description></item></rss>`)[0];
    expect(item?.imageUrl).toBeNull();
    expect(item?.paragraphs.length).toBe(1);
  });
  it("keeps risky claims in review while allowing ordinary appointments", () => {
    expect(portalSafetyHold("Amway names a new executive")).toBe(false);
    expect(portalSafetyHold("A supplement cures cancer")).toBe(true);
    expect(portalSafetyHold("A guaranteed income compensation plan")).toBe(true);
    expect(portalSafetyHold("FTC files a complaint")).toBe(true);
  });
  it("removes feed boilerplate without inventing body text", () => expect(portalParagraphs("<p>The company opened its office.</p><p>Read More</p>")).toEqual(["The company opened its office."]));
  it("escapes remote feed markup and attributes the source", () => {
    const html = portalBody(['<img src=x onerror="attack()">'], "Source", "https://example.com/news", "en");
    expect(html).toContain('&lt;img');
    expect(html).not.toContain('<img');
    expect(html).toContain('href="https://example.com/news"');
  });
});
it("extracts a publisher media thumbnail when no enclosure or embedded img exists", () => {
  const item=parsePortalFeed('<rss><item><title>Amway announces an event</title><link>https://example.com/event</link><description>The company and its team.</description><media:thumbnail url="https://example.com/news-photo.jpg" /></item></rss>')[0];
  expect(item?.imageUrl).toBe('https://example.com/news-photo.jpg');
});

it("requires a headline subject or explicit sector context before editorial publication", () => {
  expect(portalEditoriallyRelevant("How mobile data rolls over", "A link to the Movva company blog", ["Movva"])).toBe(false);
  expect(portalEditoriallyRelevant("Movva opens a new market", "Company announcement", ["Movva"])).toBe(true);
  expect(portalEditoriallyRelevant("New market opens", "The regional direct-selling industry welcomed the move", [])).toBe(true);
});
