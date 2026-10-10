/** Corporate releases distributed by wire services: separate the distribution platform from the original issuer. Deterministic, no AI. */
const PLATFORMS: Record<string, string> = {
  "prnewswire.com": "PR Newswire", "prnewswire.co.uk": "PR Newswire", "newswire.ca": "PR Newswire",
  "businesswire.com": "Business Wire", "globenewswire.com": "GlobeNewswire", "accesswire.com": "ACCESSWIRE", "accessnewswire.com": "ACCESSWIRE",
};

/** Exact host or genuine subdomain only (no substring matches). */
export function wirePlatform(url: string | null): string | null {
  let host = ""; try { host = new URL(url ?? "").hostname.toLowerCase().replace(/^www\./, ""); } catch { return null; }
  for (const [d, name] of Object.entries(PLATFORMS)) if (host === d || host.endsWith(`.${d}`)) return name;
  return null;
}

const DATELINE = /\/\s*(?:PRNewswire(?:-[A-Za-z]+)?|PR Newswire|Business Wire|BUSINESS WIRE|GLOBE NEWSWIRE|GlobeNewswire|ACCESSWIRE|ACCESS Newswire)\s*\/?\s*[-–—]{1,2}\s*([^\n]{2,160})/;

/** The issuer named right after the wire dateline ("CITY, Date /PRNewswire/ -- Issuer ..."). */
export function datelineIssuerText(text: string): string | null {
  const m = DATELINE.exec(text);
  return m?.[1]?.trim() ?? null;
}

const norm = (s: string) => s.toLowerCase().replace(/[®™©]/g, "").replace(/[.,]/g, " ")
  .replace(/\b(inc|incorporated|corp|corporation|co|company|llc|ltd|limited|plc|sa|ag|ab|nv|holdings?|group)\b/g, " ").replace(/\s+/g, " ").trim();

/** Returns the matched company name when the release's dateline issuer is exactly one of the company's names. */
export function matchIssuer(text: string, companyNames: string[]): string | null {
  const after = datelineIssuerText(text);
  if (!after) return null;
  const lead = norm(after);
  for (const n of companyNames) {
    const c = norm(n);
    if (c.length < 3) continue;
    if (lead === c || lead.startsWith(`${c} `) || lead.startsWith(`${c}(`)) return n;
  }
  return null;
}

export type WireProvenance = { classification: "VERIFIED_CORPORATE_RELEASE_VIA_WIRE"; distribution_platform: string; original_issuer: string };

/** Per-release check: wire host + identified company + dateline issuer matches that company + verifiable date. Otherwise null (stays tier D). */
export function verifiedWireRelease(url: string | null, text: string, companyNames: string[], publishedAt: string | null): WireProvenance | null {
  const platform = wirePlatform(url);
  if (!platform || !companyNames.length || !publishedAt || Number.isNaN(Date.parse(publishedAt))) return null;
  const issuer = matchIssuer(text, companyNames);
  return issuer ? { classification: "VERIFIED_CORPORATE_RELEASE_VIA_WIRE", distribution_platform: platform, original_issuer: issuer } : null;
}
