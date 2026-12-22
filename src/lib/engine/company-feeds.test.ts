import { expect, it, vi } from "vitest";
import { advertisedCompanyFeeds, companyFeedFetch, companyFeedUrl, discoverCompanyFeeds } from "./company-feeds.server";
import { portalOnTopic } from "./portal-rss";

it("recognizes catalog companies outside the fixed keywords without matching unrelated substrings", () => {
  expect(portalOnTopic("proWIN Winter opens a logistics center", "The new facility opens in June", ["proWIN Winter"])).toBe(true);
  expect(portalOnTopic("Acmeglobalized rail network", "The railway opens", ["Acme", "Global", "IT"])).toBe(false);
  expect(portalOnTopic("Racco launches a distribution center", "The company opened the facility", ["Racco"])).toBe(true);
  expect(portalOnTopic("QNET brings emerging talent into watchmaking", "A new design partnership", ["QNET"])).toBe(true);
  expect(portalOnTopic("Life in a seaside home", "A club meets for lunch", ["Life", "Home", "Club"])).toBe(false);
});
it("accepts only feed links on the company's verified HTTPS domain", () => {
  expect(advertisedCompanyFeeds('<link rel="alternate" type="application/rss+xml" href="/news/feed/"><link rel="alternate" type="application/atom+xml" href="https://evil.test/feed">', 'https://company.test/', 'company.test')).toEqual(['https://company.test/news/feed/']);
  for (const url of ['http://company.test/feed', 'https://company.test.evil.test/feed', 'https://user:pass@company.test/feed', 'https://127.0.0.1/feed'])
    expect(() => companyFeedUrl(url, 'company.test')).toThrow();
});
it("rejects private DNS and off-domain redirects before fetching their targets", async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'https://evil.test/feed' } }));
  await expect(companyFeedFetch('https://company.test/feed', 'company.test', AbortSignal.timeout(1000), fetcher as typeof fetch, async () => ['10.1.1.1'])).rejects.toThrow('public address');
  expect(fetcher).not.toHaveBeenCalled();
  await expect(companyFeedFetch('https://company.test/feed', 'company.test', AbortSignal.timeout(1000), fetcher as typeof fetch, async () => ['8.8.8.8'])).rejects.toThrow('verified company domain');
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("isolates a coverage database outage so the caller can continue its publication stages", async () => {
  const db = { rpc: vi.fn(async () => ({ error: { message: 'coverage database unavailable' } })) };
  await expect(discoverCompanyFeeds(db as never)).rejects.toThrow('coverage database unavailable');
});
it("registers a working official feed while independently checkpointing a failed company", async () => {
  const rpc = vi.fn(async (name: string, args?: any) => name === 'company_feed_candidates'
    ? { data: [{ company_id: 'good', domain: 'good.test', start_url: 'https://good.test/', domain_verified: true }, { company_id: 'bad', domain: 'bad.test', start_url: 'https://bad.test/', domain_verified: true }], error: null }
    : { data: args.p_feed ? 'new-source' : null, error: null });
  const fetcher = vi.fn(async (url: URL | RequestInfo) => String(url).includes('bad.test')
    ? new Response('Unavailable', { status: 503 })
    : new Response('<rss><item><title>Company launches a program</title><link>https://good.test/news/launch</link><description>The company announced its new program.</description></item></rss>'));
  const result = await discoverCompanyFeeds({ rpc } as never, fetcher as typeof fetch, async () => ['8.8.8.8']);
  expect(result).toMatchObject({ checked: 2, added: 1 });
  expect(rpc.mock.calls.filter(([name]) => name === 'company_feed_record')).toHaveLength(2);
  expect(rpc.mock.calls).toContainEqual(['company_feed_record', expect.objectContaining({ p_company: 'bad', p_feed: null })]);
});
