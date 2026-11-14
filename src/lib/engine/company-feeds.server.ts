import type { SupabaseClient } from "@supabase/supabase-js";
import { checkShape, dohResolver, isPrivateIp, matchIdentity, registrable, type Resolver } from "../companies/site-check";
import { parsePortalFeed } from "./portal-rss";

export function companyFeedUrl(raw: string, domain: string) {
  const url = checkShape(raw);
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const base = domain.toLowerCase().replace(/^www\./, "");
  if (host !== base && !host.endsWith(`.${base}`)) throw new Error("Feed leaves the verified company domain");
  return url;
}

/** Every hop is HTTPS, public-address checked, same-company and size/time bounded. */
export async function companyFeedFetch(raw: string, domain: string, signal: AbortSignal, fetchImpl: typeof fetch = fetch, resolve: Resolver = dohResolver(fetchImpl)) {
  let url = companyFeedUrl(raw, domain);
  for (let hop = 0; hop <= 3; hop++) {
    signal.throwIfAborted();
    const addresses = await resolve(url.hostname);
    if (!addresses.length || addresses.some(isPrivateIp)) throw new Error("Company host has no public address");
    signal.throwIfAborted();
    const response = await fetchImpl(url, { redirect: "manual", credentials: "omit", signal,
      headers: { accept: "application/rss+xml, application/atom+xml, application/xml, text/html;q=0.8", "user-agent": "MLMGlobeMonitor/1.0" } });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || hop === 3) throw new Error("Invalid company feed redirect");
      url = companyFeedUrl(new URL(location, url).href, domain); continue;
    }
    if (!response.ok || !response.body) throw new Error(`Company feed HTTP ${response.status}`);
    const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > 2_000_000) { await reader.cancel(); throw new Error("Company feed exceeds size limit"); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return { url: url.href, body: new TextDecoder().decode(bytes) };
  }
  throw new Error("Company feed redirect limit");
}

export function advertisedCompanyFeeds(html: string, page: string, domain: string) {
  const feeds: string[] = [];
  for (const link of html.match(/<link\b[^>]*>/gi) ?? []) {
    const attr = (name: string) => link.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1];
    if (!/alternate/i.test(attr("rel") ?? "") || !/(?:rss|atom)\+xml/i.test(attr("type") ?? "")) continue;
    try { feeds.push(companyFeedUrl(new URL((attr("href") ?? "").replace(/&amp;/g, "&"), page).href, domain).href); } catch { /* external/unsafe feed stays excluded */ }
  }
  return [...new Set(feeds)].slice(0, 3);
}

/** Progress is persisted per verified domain. A broken site cannot consume the next cycle. */
export async function discoverCompanyFeeds(db: SupabaseClient, fetchImpl: typeof fetch = fetch, resolve: Resolver = dohResolver(fetchImpl)) {
  const candidates = await db.rpc("company_feed_candidates" as never, { p_limit: 6 } as never);
  if (candidates.error) throw new Error(candidates.error.message);
  const results = await Promise.all(((candidates.data ?? []) as { company_id: string; domain: string; start_url: string | null; names: string[]; domain_verified: boolean }[]).map(async candidate => {
    const signal = AbortSignal.timeout(18_000);
    let feed: string | null = null; let error: string | null = null; let identity: string | null = null;
    try {
      if (!candidate.domain || !candidate.start_url) throw new Error("Company has no official website in the catalog; retry after catalog updates");
      const page = await companyFeedFetch(candidate.start_url, candidate.domain, signal, fetchImpl, resolve);
      if (!candidate.domain_verified) {
        const match = matchIdentity(candidate.names, page.body, registrable(candidate.domain));
        if (!match.ok) throw new Error("Official website identity requires review; other companies continue");
        identity = match.signal;
      }
      const urls = parsePortalFeed(page.body).length ? [page.url] : [
        ...advertisedCompanyFeeds(page.body, page.url, candidate.domain),
        new URL("/feed/", page.url).href,
        new URL("/blogs/news.atom", page.url).href,
        new URL("/rss/news-releases.xml", page.url).href,
      ];
      for (const url of [...new Set(urls)]) {
        signal.throwIfAborted();
        try {
          const response = url === page.url ? page : await companyFeedFetch(url, candidate.domain, signal, fetchImpl, resolve);
          if (parsePortalFeed(response.body).length) { feed = response.url; break; }
        } catch (failure) { error = (failure as Error).message.slice(0, 180); }
      }
    } catch (failure) { error = (failure as Error).message.slice(0, 180); }
    const saved = await db.rpc("company_feed_record" as never, { p_company: candidate.company_id, p_domain: candidate.domain, p_feed: feed, p_error: feed ? null : (error ?? "No usable RSS/Atom feed advertised"), p_identity: identity } as never);
    if (saved.error) return { company: candidate.company_id, feed, error: saved.error.message, recorded: false };
    return { company: candidate.company_id, feed, error: feed ? null : error, recorded: true, added: !!saved.data };
  }));
  return { checked: results.length, added: results.filter(result => result.added).length, results };
}
