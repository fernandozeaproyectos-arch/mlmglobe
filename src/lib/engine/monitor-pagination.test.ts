import { afterEach, expect, it, vi } from 'vitest';
import { runSource } from './monitor.server';
afterEach(() => vi.unstubAllGlobals());
it('reads real WordPress feed pages when the generator tag is hidden and keeps healthy pages after a failure', async () => {
  const feed = (n: number) => `<rss><channel><item><title>Amway announces program ${n}</title><link>https://company.test/news/${n}</link><description><![CDATA[<p>Amway announced its new program and its distribution team.</p><img src="https://company.test/wp-content/uploads/${n}.jpg">]]></description></item></channel></rss>`;
  const fetcher = vi.fn(async (raw: string) => {
    const page = new URL(raw).searchParams.get('paged');
    return page === '3' ? new Response('Unavailable', { status: 503 }) : new Response(feed(page === '2' ? 2 : 1), { headers: { 'content-type': 'application/rss+xml' } });
  });
  vi.stubGlobal('fetch', fetcher);
  const rpc = vi.fn(async (_name: string, args: any) => ({ data: { items_found: args.p_items.length, new_items: args.p_items.length }, error: null }));
  const db = { rpc, from(table: string) {
    const chain: any = new Proxy({}, { get(_, key) {
      if (key === 'then') return (resolve: any) => resolve({ data: table === 'monitoring_runs' ? { id: 'run' } : table === 'watchlist_items' ? { label: 'Amway' } : [], error: null });
      return () => chain;
    } }); return chain;
  } };
  const result = await runSource(db as never, { id: 'source', url: 'https://company.test/', feed_url: 'https://company.test/feed/', content_hash: null });
  expect(result).toMatchObject({ status: 'completed', items_found: 2, page_errors: ['HTTP 503 from company.test'] });
  expect(fetcher.mock.calls.map(([url]) => new URL(url).searchParams.get('paged'))).toEqual([null,'2','3']);
  expect(rpc.mock.calls[0]?.[1].p_items.map((item: any) => item.url)).toEqual(['https://company.test/news/1','https://company.test/news/2']);
});
