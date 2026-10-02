// Pure, dependency-free pipeline logic (unit-tested). Server-only callers.
import { createHash } from "node:crypto";

export type Item = { title: string; url: string; published?: string | undefined; text: string };
export type CompanyRow = { id: string; legal_name: string; trade_name: string | null };
export type DomainRow = { company_id: string; normalized_domain: string; status: string };
export type CountryRow = { id: string; iso_code: string; name_en: string; name_es: string };

export const MAX_ITEMS = 20;
export const RELEVANCE_THRESHOLD = 12;
/** Industry terms: at least one of these (or a tracked company) is required for "relevant". */
export const INDUSTRY_KEYWORDS = ["direct selling", "network marketing", "mlm", "multi-level", "venta directa", "multinivel", "distributor", "distribuidor", "compensation plan", "plan de compensación", "pyramid", "pirámide"];
/** Generic business terms: add to the score but never make a story relevant on their own (wire feeds are full of them). */
export const KEYWORDS = [...INDUSTRY_KEYWORDS, "ftc", "lawsuit", "demanda", "acquisition", "adquisición", "launch", "lanzamiento", "ceo", "revenue", "ingresos", "regulator", "regulador"];

export const strip = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
export const tag = (b: string, t: string) => b.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, "i"))?.[1];

export function canonicalUrl(u: string) {
  try {
    const x = new URL(u.trim());
    if (!/^https?:$/.test(x.protocol)) return null;
    x.hash = "";
    [...x.searchParams.keys()].filter((k) => /^utm_|^fbclid$|^gclid$/i.test(k)).forEach((k) => x.searchParams.delete(k));
    x.hostname = x.hostname.replace(/^www\./, "").toLowerCase();
    if (x.pathname.length > 1) x.pathname = x.pathname.replace(/\/+$/, "");
    return x.toString().replace(/\/$/, "");
  } catch { return null; }
}
export const normTitle = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const fingerprint = (url: string, title: string) => createHash("sha256").update(`${canonicalUrl(url) ?? url}|${normTitle(title)}`).digest("hex");
export const contentHash = (text: string) => createHash("sha256").update(text).digest("hex");

export function isFeed(type: string, body: string) {
  return /xml|rss|atom/i.test(type) || /^\s*(<\?xml[^>]*>\s*)?<(rss|feed)[\s>]/i.test(body.slice(0, 500));
}

export function parseFeed(xml: string): Item[] {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  const out: Item[] = [];
  for (const b of blocks.slice(0, MAX_ITEMS)) {
    const link = strip(tag(b, "link") ?? b.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? "");
    const title = strip(tag(b, "title") ?? "");
    const published = strip(tag(b, "pubDate") ?? tag(b, "published") ?? tag(b, "updated") ?? "");
    if (!title || !canonicalUrl(link)) continue;
    out.push({ title, url: link, text: strip(tag(b, "description") ?? tag(b, "summary") ?? tag(b, "content") ?? "").slice(0, 4000), ...(published ? { published } : {}) });
  }
  return out;
}

/** Ordinary web page: emits one "page changed" item only when a previous hash exists and differs. */
export function pageChange(body: string, url: string, previousHash: string | null) {
  const text = strip(body).slice(0, 20000);
  const hash = contentHash(text);
  const items: Item[] = previousHash && previousHash !== hash
    ? [{ title: `Page changed: ${strip(tag(body, "title") ?? url).slice(0, 200)}`, url, text: text.slice(0, 4000) }]
    : [];
  return { hash, items };
}

const has = (hay: string, n: string) => n.length > 2 && ` ${hay} `.includes(` ${normTitle(n)} `);

const GENERIC_WORDS = new Set(["smart", "life", "best", "world", "global", "nature", "total", "health", "pure", "one", "new", "first", "royal", "prime", "vital", "natural", "united", "premier", "star", "gold", "green", "plus", "max", "true", "real", "home", "beauty", "care", "wellness", "group", "international", "foundation", "glam", "unity", "harmony", "balance", "essential", "essentials", "living", "family", "future", "vision", "hope", "joy"]);
/** One-word company names that are ordinary words (Smart, Life, World...) and so prove nothing on their own. */
export const isGenericName = (n: string) => { const w = normTitle(n).split(" ").filter(Boolean); return w.length === 1 && GENERIC_WORDS.has(w[0]!); };

/** Rule-based relevance 0–100 with a human-readable explanation. No AI cost. */
export function relevance(it: Item, companyNames: string[], sourceLabel = "") {
  const hay = normTitle(`${it.title} ${it.text}`);
  // A source's own name (e.g. "FTC" on the FTC feed) is not evidence of relevance.
  const own = normTitle(sourceLabel);
  const kw = KEYWORDS.filter((k) => has(hay, k) && !has(own, k));
  const matched = [...new Set(companyNames.filter((n) => has(hay, n)))];
  // A common one-word name (Smart, Life, World...) alone is not evidence; it counts only with an industry keyword.
  const industry = kw.some((k) => INDUSTRY_KEYWORDS.includes(k));
  const cos = matched.filter((n) => !isGenericName(n) || industry);
  const score = Math.min(100, kw.length * 12 + cos.length * 30);
  const explanation = [kw.length ? `keywords: ${kw.join(", ")}` : "no topic keywords", cos.length ? `companies: ${cos.join(", ")}` : "no tracked company named", ...(matched.length > cos.length ? [`ignored generic names: ${matched.filter((n) => !cos.includes(n)).join(", ")}`] : [])].join("; ");
  const anchored = cos.length > 0 || industry;
  return { score, explanation, label: anchored && score >= RELEVANCE_THRESHOLD ? ("relevant" as const) : ("low" as const) };
}

export function suggestEntities(it: Item, cos: CompanyRow[], doms: DomainRow[], ctry: CountryRow[]) {
  const hay = normTitle(`${it.title} ${it.text}`);
  let host = ""; try { host = new URL(it.url).hostname.replace(/^www\./, "").toLowerCase(); } catch { /* none */ }
  const companies: { id: string; name: string; why: "name" | "domain" }[] = [];
  for (const c of cos) if ([c.legal_name, c.trade_name].some((n) => n && has(hay, n))) companies.push({ id: c.id, name: c.trade_name ?? c.legal_name, why: "name" });
  for (const d of doms) {
    if (d.status === "rejected" || !host || !(host === d.normalized_domain || host.endsWith(`.${d.normalized_domain}`))) continue;
    if (companies.some((c) => c.id === d.company_id)) continue;
    const c = cos.find((x) => x.id === d.company_id);
    if (c) companies.push({ id: c.id, name: c.trade_name ?? c.legal_name, why: "domain" });
  }
  const countries = ctry.filter((c) => [c.name_en, c.name_es].some((n) => n.length > 3 && has(hay, n))).map((c) => ({ id: c.id, name: c.name_en, iso: c.iso_code }));
  const companyNames = cos.flatMap((c) => [c.legal_name, c.trade_name].filter((n): n is string => !!n));
  return { companies, countries, companyNames };
}

/** Builds the JSON row handed to public.engine_record_run. */
export function toDetection(it: Item, cos: CompanyRow[], doms: DomainRow[], ctry: CountryRow[], channel: "monitor" | "n8n", sourceLabel = "") {
  const url = canonicalUrl(it.url);
  if (!url) return null;
  const e = suggestEntities(it, cos, doms, ctry);
  const r = relevance(it, e.companyNames, sourceLabel);
  const t = it.published ? Date.parse(it.published) : NaN;
  return {
    title: it.title.slice(0, 500), url, text: it.text, fingerprint: fingerprint(url, it.title), channel,
    score: r.score, explanation: r.explanation, observed_at: Number.isNaN(t) ? null : new Date(t).toISOString(),
    entities: { companies: e.companies, countries: e.countries },
    company_id: e.companies.length === 1 ? e.companies[0]?.id ?? null : null,
    country_id: e.countries.length === 1 ? e.countries[0]?.id ?? null : null,
  };
}
