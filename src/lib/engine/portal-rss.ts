/** Rules adapted from the uploaded engine/ingest.py, without false language fallbacks. */
import { canonicalUrl, normTitle, strip, tag, type Item } from "./pipeline";

export const PORTAL_POLICY = "rss-portal-v1";
export const PORTAL_INTERVAL_MINUTES = 30;
export const PORTAL_KEYWORDS = ["direct selling", "direct sales", "mlm", "multinivel", "network marketing", "amway", "mary kay", "herbalife", "nu skin", "nuskin", "usana", "avon", "tupperware", "scentsy", "rodan", "beachbody", "bepic", "acrux", "immunotec", "coway", "primebiome", "compensation plan", "nutrilite", "timewise", "herbalife nutrition", "direct selling association", "wfdsa", "doterra", "young living", "primerica", "shaklee", "melaleuca", "arbonne", "mannatech", "lifevantage", "nature's sunshine", "forever living", "oriflame", "isagenix", "jeunesse", "4life", "market america", "monat", "plexus", "zinzino", "color street", "pampered chef", "vorwerk", "venta directa", "vendas diretas"];
export type PortalItem = Item & { paragraphs: string[]; imageUrl: string | null; language: "en" | "es" | "pt" | null };
const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const normalizeTopic = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const sectorTerms = PORTAL_KEYWORDS.map(normalizeTopic);
const genericCompanyNames = new Set(["life", "home", "club", "group", "global", "international", "health", "beauty", "natural", "network", "world", "company", "wellness"]);

export function portalOnTopic(title: string, body: string, companyNames: string[] = []) {
  const normalized = ` ${normalizeTopic(`${title} ${body}`)} `;
  if (sectorTerms.some(term => normalized.includes(` ${term} `))) return true;
  // A catalog name is relevance evidence only. Short ambiguous fragments cannot establish relevance.
  return companyNames.some(name => {
    const term = normalizeTopic(name);
    return term.length >= 4 && !genericCompanyNames.has(term) && normalized.includes(` ${term} `);
  });
}
const explicitSectorTerms = [
  "direct selling", "direct sales", "mlm", "multinivel", "network marketing",
  "venta directa", "vendas diretas", "venda direta", "vente directe",
];

export function portalEditoriallyRelevant(title: string, body: string, companyNames: string[]) {
  // An incidental brand mention in the body is enough for discovery, but not publication.
  if (portalOnTopic(title, "", companyNames)) return true;
  const normalizedBody = ` ${normalizeTopic(body)} `;
  return explicitSectorTerms.some(term => normalizedBody.includes(` ${term} `));
}
export function portalParagraphs(raw: string) {
  const html = decode(raw).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  const blocks = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((match) => match[1] ?? "");
  return (blocks.length ? blocks : [html]).map(strip)
    .map((text) => text.split(/The post .* first appeared on/i)[0]?.trim() ?? "")
    .filter((text) => text && !/first appeared on|Read More|Lea m[aá]s|View the full release|All rights reserved/i.test(text))
    .slice(0, 100);
}
/** The original text remains in its actual language; no failed translation is relabelled. */
export function portalLanguage(text: string, declared?: string | null): "en" | "es" | "pt" | null {
  const hay = ` ${text.toLowerCase()} `;
  const counts = {
    en: (hay.match(/\b(?:the|and|with|its|announced|announces|named|selling)\b/g) ?? []).length,
    es: (hay.match(/\b(?:el|los|las|una|para|empresa|anunci[oó]|venta|directa)\b/g) ?? []).length,
    pt: (hay.match(/\b(?:os|uma|não|com|empresa|anunciou|venda|direta|também)\b/g) ?? []).length,
  };
  const ordered = (Object.entries(counts) as ["en" | "es" | "pt", number][]).sort((a, b) => b[1] - a[1]);
  const first = ordered[0]; const second = ordered[1];
  if (first && second && first[1] >= 2 && first[1] > second[1]) return first[0];
  const normalized = declared?.toLowerCase().split(/[-_]/)[0];
  return normalized === "en" || normalized === "es" || normalized === "pt" ? normalized : null;
}
/** RSS items retain their own content:encoded ahead of a short discovery summary. */
export function parsePortalFeed(xml: string): PortalItem[] {
  const channelLang = strip(tag(xml, "language") ?? "");
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  const items: PortalItem[] = [];
  for (const block of blocks.slice(0, 100)) {
    const link = strip(tag(block, "link") ?? block.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] ?? "");
    const url = canonicalUrl(link); const title = strip(tag(block, "title") ?? "");
    if (!url || !title) continue;
    const choices = [tag(block, "content:encoded"), tag(block, "content"), tag(block, "description"), tag(block, "summary")]
      .filter((value): value is string => typeof value === "string");
    const raw = choices.sort((a, b) => strip(decode(b)).length - strip(decode(a)).length)[0] ?? "";
    const paragraphs = portalParagraphs(raw);
    const text = paragraphs.join("\n").slice(0, 100_000);
    const published = strip(tag(block, "pubDate") ?? tag(block, "published") ?? tag(block, "updated") ?? "");
    const enclosure = block.match(/<(?:enclosure|media:content|media:thumbnail)\b[^>]*(?:url|href)=["']([^"']+)["']/i)?.[1];
    const embedded = decode(raw).match(/<img\b[^>]*src=["']([^"']+)["']/i)?.[1];
    let imageUrl: string | null = null;
    try { if (enclosure || embedded) imageUrl = new URL((enclosure ?? embedded ?? "").replace(/&amp;/g, "&"), url).href; } catch { /* optional cover */ }
    items.push({ title, url, text, paragraphs, imageUrl, language: portalLanguage(`${title} ${text}`, channelLang), ...(published ? { published } : {}) });
  }
  return items;
}
export function portalDedupeKey(url: string, title: string) {
  return { url: canonicalUrl(url), title: normTitle(title) };
}
/** Deviation retained for truth/safety: harmful medical, earnings and unresolved legal claims need review. */
export function portalSafetyHold(text: string) {
  return /\b(?:lawsuit|fraud|illegal|complaint|ftc|federal trade commission|cures?|treats? (?:cancer|diabetes|disease)|guaranteed income|earn (?:money|\$)|get rich|clinically proven|income claims?|compensation plan)\b/i.test(text);
}
export function portalBody(paragraphs: string[], publication: string, url: string, language: "en" | "es" | "pt") {
  const label = { en: "According to", es: "Según", pt: "Segundo" }[language];
  return `<p>${label} <a href="${escapeHtml(url)}">${escapeHtml(publication)}</a>:</p>\n` + paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("\n");
}
