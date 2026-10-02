// Deterministic, server-side official-website checker (no AI). Fetch and DNS are injectable for tests.

export const SITE_LIMITS = { timeoutMs: 15_000, maxRedirects: 5, maxBytes: 2 * 1024 * 1024 };
const UA = "Mozilla/5.0 (compatible; MLMGlobeVerifier/1.0; +https://mlmglobe.com)";
const TWO_LEVEL = /^(com|co|net|org|gob|gov|ac|edu|or|ne)\.[a-z]{2}$/;

export type Resolver = (host: string) => Promise<string[]>;
export type CheckResult =
  | { ok: true; requestedUrl: string; finalUrl: string; domain: string; title: string; signal: string }
  | { ok: false; requestedUrl: string; finalUrl: string | null; code: string; outcome: "B" | "C"; title?: string };

export class CheckError extends Error { constructor(public code: string, public outcome: "B" | "C" = "B") { super(code); } }

/** Registrable domain using a small, explicit list of two-level public suffixes (com.mx, co.jp, com.sg ...). */
export function registrable(host: string) {
  const p = host.toLowerCase().replace(/\.$/, "").split(".");
  if (p.length < 2) return host;
  const last2 = p.slice(-2).join(".");
  return TWO_LEVEL.test(last2) && p.length >= 3 ? p.slice(-3).join(".") : last2;
}

export function isPrivateIp(ip: string) {
  const v = ip.toLowerCase();
  if (v.includes(":")) return v === "::1" || v === "::" || /^(fc|fd|fe8|fe9|fea|feb)/.test(v) || v.startsWith("::ffff:");
  const o = v.split(".").map(Number);
  if (o.length !== 4 || o.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = o as [number, number, number, number];
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19));
}

/** URL shape rules applied to the first URL and every redirect hop. */
export function checkShape(raw: string): URL {
  let u: URL;
  try { u = new URL(raw); } catch { throw new CheckError("invalid_url"); }
  if (u.protocol !== "https:") throw new CheckError("not_https");
  if (u.username || u.password) throw new CheckError("credentials_in_url");
  if (u.port && u.port !== "443") throw new CheckError("non_standard_port");
  const h = u.hostname.toLowerCase();
  if (/^\[|^\d+\.\d+\.\d+\.\d+$/.test(h) || !h.includes(".") || /(^|\.)(localhost|local|internal|lan|home|corp)$/.test(h)) throw new CheckError("private_host");
  return u;
}

export const dohResolver = (fetchImpl: typeof fetch = fetch): Resolver => async (host) => {
  const out: string[] = [];
  for (const t of ["A", "AAAA"]) {
    const r = await fetchImpl(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${t}`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new CheckError("dns_failed");
    const j = (await r.json()) as { Answer?: { type: number; data: string }[] };
    for (const a of j.Answer ?? []) if (a.type === 1 || a.type === 28) out.push(a.data);
  }
  return out;
};

async function safeHost(u: URL, resolve: Resolver) {
  const ips = await resolve(u.hostname);
  if (!ips.length) throw new CheckError("dns_no_address");
  if (ips.some(isPrivateIp)) throw new CheckError("private_address");
}

/** Fetches HTML with manual redirects; each hop is shape-checked, DNS-checked and must stay in the same registrable domain. */
export async function fetchOfficial(raw: string, fetchImpl: typeof fetch = fetch, resolve: Resolver = dohResolver(fetchImpl)) {
  let url = checkShape(raw);
  const family = registrable(url.hostname);
  const signal = AbortSignal.timeout(SITE_LIMITS.timeoutMs);
  for (let hop = 0; ; hop++) {
    await safeHost(url, resolve);
    let r: Response;
    try {
      r = await fetchImpl(url.toString(), { redirect: "manual", signal, credentials: "omit", headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" } });
    } catch (e) {
      const n = (e as Error)?.name ?? "";
      throw new CheckError(n === "TimeoutError" || n === "AbortError" ? "timeout" : "unreachable_or_tls");
    }
    if (r.status >= 300 && r.status < 400) {
      if (hop >= SITE_LIMITS.maxRedirects) throw new CheckError("too_many_redirects");
      const loc = r.headers.get("location");
      if (!loc) throw new CheckError("redirect_without_location");
      url = checkShape(new URL(loc, url).toString());
      if (registrable(url.hostname) !== family) throw new CheckError("external_redirect", "C");
      continue;
    }
    if (r.status === 401 || r.status === 403 || r.status === 429) throw new CheckError("access_blocked");
    if (!r.ok || !r.body) throw new CheckError(`http_${r.status}`);
    const type = r.headers.get("content-type") ?? "";
    if (!/text\/html|application\/xhtml/i.test(type)) throw new CheckError("not_html");
    if (Number(r.headers.get("content-length") ?? 0) > SITE_LIMITS.maxBytes) throw new CheckError("too_large");
    const reader = r.body.getReader(); const parts: Uint8Array[] = []; let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.byteLength;
      if (n > SITE_LIMITS.maxBytes) { await reader.cancel(); throw new CheckError("too_large"); }
      parts.push(value);
    }
    const buf = new Uint8Array(n); let o = 0; for (const p of parts) { buf.set(p, o); o += p.byteLength; }
    return { finalUrl: url.toString(), domain: family, html: new TextDecoder("utf-8").decode(buf) };
  }
}

const SUFFIX = /\b(inc|incorporated|llc|ltd|limited|corp|corporation|co|company|gmbh|ag|se|kg|bv|nv|plc|pte|sdn bhd|bhd|sa de cv|s de rl de cv|sapi de cv|sas|sa|srl|ltda|spa|kk)\b/g;
const GENERIC = new Set(["life", "health", "beauty", "natural", "global", "world", "home", "vida", "salud", "network", "direct", "club", "store", "shop", "group", "international"]);

export function norm(s: string) {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&amp;/g, "&").replace(/&[a-z#0-9]+;/g, " ")
    .replace(/[®™©]/g, "").replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9fff]+/g, " ").replace(SUFFIX, " ").replace(/\s+/g, " ").trim();
}
const decode = (s: string) => s.replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** First-party identity signals only: title, og:site_name, application-name, JSON-LD Organization name, first h1. */
export function identitySignals(html: string) {
  const pick = (re: RegExp) => { const m = html.match(re); return m?.[1] ? decode(m[1]).replace(/<[^>]+>/g, " ").trim() : ""; };
  const ld = [...html.matchAll(/"@type"\s*:\s*"(?:Organization|Corporation|Brand|WebSite)"[^}]{0,400}?"name"\s*:\s*"([^"]{1,120})"/g)].map((m) => decode(m[1] ?? ""));
  return {
    title: pick(/<title[^>]*>([\s\S]{0,300}?)<\/title>/i),
    site: pick(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']{1,200})/i) || pick(/<meta[^>]+content=["']([^"']{1,200})["'][^>]+property=["']og:site_name/i),
    app: pick(/<meta[^>]+name=["']application-name["'][^>]+content=["']([^"']{1,200})/i),
    ld: ld.join(" | "),
    h1: pick(/<h1[^>]*>([\s\S]{0,300}?)<\/h1>/i),
  };
}

/**
 * Conservative deterministic match. A strong signal (title segment, og:site_name, application-name, JSON-LD name)
 * must contain the whole normalized name as a token sequence AND the official domain label must contain the compact
 * name; otherwise the signal must equal the name exactly. Short or generic single-word names require an exact equality.
 */
export function matchIdentity(names: string[], html: string, domain: string): { ok: boolean; signal: string; title: string } {
  const s = identitySignals(html);
  const label = domain.split(".")[0] ?? "";
  const strong: [string, string][] = [
    ...s.title.split(/\s[|\-–—:·•]\s|\s\|\s|\|/).map((x) => ["title", x] as [string, string]),
    ["og:site_name", s.site], ["application-name", s.app], ...s.ld.split(" | ").map((x) => ["json-ld", x] as [string, string]),
    ["h1", s.h1],
  ];
  for (const raw of names) {
    const n = norm(raw);
    if (n.length < 2) continue;
    const compact = n.replace(/ /g, "");
    const weak = !n.includes(" ") && (n.length < 5 || GENERIC.has(n));
    const inDomain = compact.length >= 3 && label.replace(/-/g, "").includes(compact);
    for (const [k, v] of strong) {
      const t = norm(v);
      if (!t) continue;
      if (t === n && (k !== "h1" || inDomain)) return { ok: true, signal: `${k} equals "${raw}"`, title: s.title };
      if (weak && k !== "h1" && label === compact && t.startsWith(`${n} `) && !GENERIC.has(n)) return { ok: true, signal: `${k} starts with "${raw}" on ${domain}`, title: s.title };
      if (!weak && inDomain && k !== "h1" && ` ${t} `.includes(` ${n} `)) return { ok: true, signal: `${k} contains "${raw}" on ${domain}`, title: s.title };
      // Domain text need not contain the name (abbreviated/group/brand domains): structured site identity must then
      // START with the full multi-token name. The URL still comes only from the master/verified source on the same domain.
      if (!weak && !inDomain && n.includes(" ") && (k === "og:site_name" || k === "json-ld" || k === "application-name") && t.startsWith(`${n} `)) return { ok: true, signal: `${k} starts with "${raw}"`, title: s.title };
    }
  }
  return { ok: false, signal: "", title: s.title };
}

export async function checkOfficialSite(url: string, names: string[], fetchImpl: typeof fetch = fetch, resolve?: Resolver): Promise<CheckResult> {
  try {
    const r = await fetchOfficial(url, fetchImpl, resolve ?? dohResolver(fetchImpl));
    const m = matchIdentity(names, r.html, r.domain);
    if (!m.ok) return { ok: false, requestedUrl: url, finalUrl: r.finalUrl, code: "identity_ambiguous", outcome: "C", title: m.title };
    return { ok: true, requestedUrl: url, finalUrl: r.finalUrl, domain: r.domain, title: m.title, signal: m.signal };
  } catch (e) {
    if (e instanceof CheckError) return { ok: false, requestedUrl: url, finalUrl: null, code: e.code, outcome: e.outcome };
    return { ok: false, requestedUrl: url, finalUrl: null, code: "unexpected_error", outcome: "B" };
  }
}
