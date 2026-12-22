import { afterEach, expect, it, vi } from "vitest";
import { encode as png } from "fast-png";
import jpeg from "jpeg-js";
import { sourceCoverCandidates, sourceImageDimensions } from "./source-photo";
import { sourceArticlePhoto, fetchSourceAsset, sourcePhotoBackfill } from "./source-photo.server";
const page = "https://directsellingnews.com/2026/11/06/plexus-celebrates-50-million-meals-donated/";
const headline = "Plexus Celebrates 50 Million Meals Donated";
const imageUrl = "https://directsellingnews.com/wp-content/uploads/plexus-meals.jpg";
const photo = png({ width: 600, height: 400, channels: 3, data: Uint8Array.from({length:600*400*3},(_,i)=>(i*71+Math.floor(i/13)*97)%256) });
const legacyPhoto = png({width:600,height:400,channels:3,data:Uint8Array.from({length:600*400*3},(_,i)=>(i*71+Math.floor(i/13)*97)%256)});
const html = `<html><head><title>${headline}</title><meta property="og:image" content="${imageUrl}"></head><body><article><h1>${headline}</h1><p>Plexus celebrates 50 million meals donated. ${"The company describes its meal donation program and its participating employees. ".repeat(5)}</p></article></body></html>`;
afterEach(() => vi.unstubAllGlobals());
it("upgrades an old publisher HTTP link to the same HTTPS article", async () => {
  const fetcher = vi.fn(async (_input: string | URL | Request) => new Response(new Uint8Array(photo).buffer));
  vi.stubGlobal('fetch', fetcher);
  await fetchSourceAsset(imageUrl.replace('https:', 'http:'), 'image/png');
  expect(fetcher.mock.calls[0]?.[0]).toBe(imageUrl);
});
it("requires public DNS for newly verified company photo hosts", async () => {
  const fetcher = vi.fn(async (_input: string | URL | Request) => Response.json({ Answer: [{ type: 1, data: '127.0.0.1' }] }));
  vi.stubGlobal('fetch', fetcher);
  await expect(fetchSourceAsset('https://newcompany.test/photo.jpg', 'image/jpeg', 1000, Date.now()+5000, ['newcompany.test'])).rejects.toThrow('public address');
  expect(fetcher.mock.calls.every(call => String(call[0]).startsWith('https://cloudflare-dns.com/'))).toBe(true);
});
it("extracts the actual article image, rejects logos and resolves relative URLs", () => {
  expect(sourceCoverCandidates(`<meta content="/images/source.jpg?a=1&amp;b=2" property="og:image"><meta name="twitter:image" content="/logo.png">`, page, "DSN")).toEqual([{ url:"https://directsellingnews.com/images/source.jpg?a=1&b=2", page, credit:"DSN" }]);
});
it("does not use an organization logo or an unrelated article in JSON-LD", () => {
  const json = { '@graph': [{ '@type': 'Organization', image: imageUrl }, { '@type':'NewsArticle', url:'https://directsellingnews.com/unrelated', image:'https://directsellingnews.com/unrelated.jpg' }, { '@type':'NewsArticle', url:page, image:{url:imageUrl} }] };
  expect(sourceCoverCandidates(`<script type="application/ld+json">${JSON.stringify(json)}</script>`,page,"DSN",headline).map(x=>x.url)).toEqual([imageUrl]);
});
it("reads source PNG and JPEG dimensions without a browser", () => {
  expect(sourceImageDimensions(photo)).toEqual({width:600,height:400,mime:'image/png'});
  const jpg = jpeg.encode({width:600,height:400,data:new Uint8Array(600*400*4).fill(120)},70).data;
  expect(sourceImageDimensions(jpg)).toEqual({width:600,height:400,mime:'image/jpeg'});
  expect(()=>sourceImageDimensions(new TextEncoder().encode('<html>error</html>'))).toThrow();
});
it("blocks a source-image redirect to private hosts before making the second request", async () => {
  const fetch = vi.fn(async () => new Response(null,{status:302,headers:{location:'https://127.0.0.1/private'}}));
  vi.stubGlobal('fetch',fetch);
  await expect(fetchSourceAsset(imageUrl,'image/jpeg')).rejects.toThrow('host not authorized');
  expect(fetch).toHaveBeenCalledTimes(1);
});
function database(options: { insertError?: boolean; generic?: boolean; articles?: any[]; history?: any[]; noSignal?: boolean; downloadError?: boolean; existingMedia?: any[]; feedImage?: string; missingSourceTitle?: boolean } = {}) {
  const queries: any[] = []; const uploads: any[] = []; const removes = vi.fn(async()=>({error:null}));
  const db = {
    queries,uploads,removes,
    storage:{from:()=>({upload:async (...args:any[])=>{uploads.push(args);return {error:null};},download:async()=>({data:options.downloadError?null:new Blob([new Uint8Array(legacyPhoto).buffer]),error:options.downloadError?{message:"Object not found"}:null}),remove:removes})},
    from(table:string) {
      let action='select'; const calls:any[]=[]; queries.push({table,calls});
      const chain:any = new Proxy({}, {get(_,key){
        if(key==='then') return (resolve:any)=>{
          if(action==='insert') return resolve({error:options.insertError?{message:'write failed'}:null});
          if(action==='update') return resolve({error:null});
          if(table==='watch_signals') return resolve({data:options.noSignal?null:{id:'signal',url:page,headline,watchlist_items:{label:'Direct Selling News',status:'active',verification_status:'verified'}},error:null});
          if(table==='sources') return resolve({data:{url:page,source_title:options.missingSourceTitle?null:headline,publication_name:'Direct Selling News',verification_status:'verified'},error:null});
          if(table==='editorial_events') return resolve({data:options.history??[],error:null});
          if(table==='media_assets') return resolve({data:options.existingMedia??[],error:null});
          if(table==='source_evidence') return resolve({data:{headings:[{image_url:options.feedImage}]},error:null});
          if(table==='articles') {
            if(calls.some((c:any)=>c[0]==='select'&&c[1]==='primary_source_id,title'))return resolve({data:{primary_source_id:'source'},error:null});
            const range=calls.find((c:any)=>c[0]==='range');
            const rows=options.articles??['article','es','pt'].map((id)=>({id,title:headline,article_language:id==='article'?'en':id,featured_image_id:options.generic===false?'real-photo':'a1b2c3d4-0000-4000-8000-000000000208',media_assets:options.generic===false?{storage_path:'legacy.png',mime_type:'image/png',rights_status:'owned',processing_status:'ready'}:undefined}));
            return resolve({data:range?rows.slice(range[1],range[2]+1):rows,error:null});
          }
          if(table==='translations') return resolve({data:[{source_article_id:'article',target_article_id:'es'},{source_article_id:'article',target_article_id:'pt'}],error:null});
          return resolve({data:null,error:null});
        };
        return (...args:any[])=>{calls.push([key,...args]);if(key==='insert'||key==='update')action=key;return chain;};
      }});return chain;
    },
  }; return db;
}
function mockSource(withImage=true) {
  vi.stubGlobal('fetch',vi.fn(async(url:any)=> new Response(String(url)===page?(withImage?html:html.replace(/<meta[^>]+>/,'')):new Uint8Array(photo).buffer)));
}
it("stores the source photograph and exact provenance without asserting a license or inventing a cover", async () => {
  mockSource(); const db=database(); const id=await sourceArticlePhoto(db,'signal');
  expect(id).toBeTruthy(); expect(db.uploads).toHaveLength(1);
  const row=db.queries.find(q=>q.table==='media_assets'&&q.calls.some((c:any)=>c[0]==='insert')).calls.find((c:any)=>c[0]==='insert')[1];
  expect(row).toMatchObject({rights_status:'editorial_source',image_source:page,credit:'Direct Selling News',processing_status:'ready'});
  expect(JSON.parse(row.rights_internal_notes)).toMatchObject({provider:'article_source',signal_id:'signal',original_url:imageUrl});
  expect(db.uploads[0][1]).toEqual(photo);
});
it("never uploads a generic fallback when the source has no image", async () => {
  mockSource(false); const db=database(); await expect(sourceArticlePhoto(db,'signal')).rejects.toThrow('no usable cover photograph');
  expect(db.uploads).toHaveLength(0);
});
it("cleans up an uploaded source image if its database insert fails", async () => {
  mockSource(); const db=database({insertError:true});await expect(sourceArticlePhoto(db,'signal')).rejects.toThrow('write failed');
  expect(db.removes).toHaveBeenCalledOnce();
});
it("repairs the published story and all translations using that story's originating source", async () => {
  mockSource(); const db=database(); expect(await sourcePhotoBackfill(db)).toMatchObject({source_photos:[{article:'article',repaired:true}]});
  const update=db.queries.find(q=>q.table==='articles'&&q.calls.some((c:any)=>c[0]==='update'));
  expect(update.calls).toContainEqual(['in','id',['article','es','pt']]);
});
it("leaves existing real uploaded photographs untouched", async () => {
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);expect(await sourcePhotoBackfill(database({generic:false}))).toMatchObject({source_photos:[],complete:true,remaining:0});expect(fetch).not.toHaveBeenCalled();
});

it("rejects a homepage or unrelated source page instead of using its sharing graphic", async () => {
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(html.replaceAll(headline,'Unrelated company news'))));
  const db=database();await expect(sourceArticlePhoto(db,'signal')).rejects.toThrow('does not match this news article');
  expect(db.uploads).toHaveLength(0);
});
it("rejects an unsafe image host found in otherwise valid source metadata", async () => {
  const fetch=vi.fn(async()=>new Response(html.replace(imageUrl,'https://127.0.0.1/private.jpg')));vi.stubGlobal('fetch',fetch);
  const db=database();await expect(sourceArticlePhoto(db,'signal')).rejects.toThrow('host not authorized');
  expect(fetch).toHaveBeenCalledTimes(1);expect(db.uploads).toHaveLength(0);
});

it("repairs a standalone Spanish article beyond the first hundred rows from its verified primary source", async () => {
  mockSource();const articles:any[]=Array.from({length:100},(_,i)=>({id:`real-${i}`,featured_image_id:`photo-${i}`,media_assets:{rights_internal_notes:'{"provider":"article_source"}'}}));
  articles.push({id:'older-es',featured_image_id:'a1b2c3d4-0000-4000-8000-000000000208'});
  const db=database({articles,noSignal:true});const result=await sourcePhotoBackfill(db);
  expect(result).toMatchObject({scanned:101,remaining:92,complete:false,source_photos:[{article:'older-es',repaired:true}]});
  const row=db.queries.find(q=>q.table==='media_assets'&&q.calls.some((c:any)=>c[0]==='insert')).calls.find((c:any)=>c[0]==='insert')[1];
  expect(JSON.parse(row.rights_internal_notes)).toMatchObject({article_id:'older-es',signal_id:null});
  expect(db.queries.filter(q=>q.table==='articles').some(q=>q.calls.some((c:any)=>c[0]==='range'&&c[1]===100))).toBe(true);
});
it("processes untouched older covers before retrying failing recent stories", async () => {
  mockSource();const articles=['failed-a','failed-b','untouched'].map(id=>({id,featured_image_id:'a1b2c3d4-0000-4000-8000-000000000208'}));
  const history=['failed-a','failed-b'].map(article_id=>({article_id,occurred_at:new Date(Date.now()-2*3600_000).toISOString()}));
  const result=await sourcePhotoBackfill(database({articles,history}),1);
  expect(result.source_photos[0]).toMatchObject({article:'untouched',repaired:true});expect(result.remaining).toBe(2);
});
it("does not overwrite a real photograph already assigned to a translation", async () => {
  mockSource();const articles=['article','es','pt'].map(id=>({id,featured_image_id:id==='es'?'real-photo':'a1b2c3d4-0000-4000-8000-000000000208',media_assets:id==='es'?{rights_internal_notes:'{"provider":"article_source"}'}:undefined}));
  const db=database({articles});expect(await sourcePhotoBackfill(db)).toMatchObject({remaining:0,complete:true});
  const update=db.queries.find(q=>q.table==='articles'&&q.calls.some((c:any)=>c[0]==='update'));
  expect(update.calls).toContainEqual(['in','id',['article','pt']]);
});

it("rejects a flat source sharing image instead of replacing one generic cover with another", async () => {
  const flat=png({width:600,height:400,channels:3,data:new Uint8Array(600*400*3).fill(90)});
  vi.stubGlobal('fetch',vi.fn(async(url:any)=>new Response(String(url)===page?html:new Uint8Array(flat).buffer)));
  const db=database();await expect(sourceArticlePhoto(db,'signal')).rejects.toThrow('simple background');expect(db.uploads).toHaveLength(0);
});


it("recovers a feed-only cover for an already published story when the original page is unavailable", async () => {
  const fetch=vi.fn(async (url:any) => String(url)===page ? new Response("unavailable",{status:503}) : new Response(new Uint8Array(photo).buffer));
  vi.stubGlobal('fetch',fetch);
  const db=database({feedImage:imageUrl});
  expect(await sourcePhotoBackfill(db,1)).toMatchObject({source_photos:[{repaired:true}]});
  expect(db.uploads).toHaveLength(1);
});
it("downloads a fresh source photo instead of reusing a ready media row whose file is missing", async () => {
  mockSource();
  const db=database({downloadError:true,existingMedia:[{id:'broken-photo',storage_path:'missing.jpg',processing_status:'ready',rights_status:'editorial_source',rights_internal_notes:JSON.stringify({provider:'article_source',signal_id:'signal'})}]});
  expect(await sourceArticlePhoto(db,'signal')).not.toBe('broken-photo');
  expect(db.uploads).toHaveLength(1);
});
it("audits and repairs broken covers even when they were previously downloaded from the source", async () => {
  mockSource();
  const db=database({downloadError:true,articles:[{id:'article',featured_image_id:'broken-photo',media_assets:{storage_path:'missing.jpg',mime_type:'image/jpeg',rights_status:'editorial_source',processing_status:'ready',rights_internal_notes:'{"provider":"article_source"}'}}]});
  expect(await sourcePhotoBackfill(db)).toMatchObject({complete:true,source_photos:[{article:'article',repaired:true}]});
});
it("finds the original lead photo in lazy-loading markup and responsive image sets", () => {
  const markup='<article><figure><img src="/placeholder.png" data-lazy-src="/original.jpg" data-srcset="/small.jpg 400w, /large.jpg 1200w"></figure></article>';
  expect(sourceCoverCandidates(markup,page,'DSN').map(x=>new URL(x.url).pathname)).toEqual(['/original.jpg','/large.jpg','/small.jpg']);
});
it("tries the article photo after a broken social-sharing image", async () => {
  vi.stubGlobal('fetch',vi.fn(async (url:any)=> String(url)===page ? new Response(html.replace('</article>', '<figure><img data-original="/real-photo.jpg"></figure></article>')) : String(url)===imageUrl ? new Response('gone',{status:404}) : new Response(new Uint8Array(photo).buffer)));
  const db=database();expect(await sourceArticlePhoto(db,'signal')).toBeTruthy();expect(db.uploads).toHaveLength(1);
});

it("recovers a verified DSN citation through its www article URL when the bare host serves the homepage", async () => {
  const wwwPage = page.replace("://", "://www.");
  const fetcher = vi.fn(async (url: string) => {
    if (url === page) return new Response(null, { status: 301, headers: { location: "https://directsellingnews.com/" } });
    if (url === wwwPage) return new Response(html);
    if (url === imageUrl) return new Response(new Uint8Array(photo).buffer);
    return new Response("<title>Direct Selling News homepage</title>");
  });
  vi.stubGlobal("fetch", fetcher);
  const db = database();
  await expect(sourceArticlePhoto(db, "signal")).resolves.toBeTruthy();
  expect(fetcher).toHaveBeenCalledWith(wwwPage, expect.anything());
  expect(db.uploads).toHaveLength(1);
});

it("uses only article-scoped metadata for a verified citation without a saved title", async () => {
  const article = { "@type": "NewsArticle", url: page, image: imageUrl };
  const pageHtml = `<script type="application/ld+json">${JSON.stringify(article)}</script><meta property="og:image" content="/generic.jpg">`;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(url === page ? pageHtml : new Uint8Array(photo).buffer)));
  const db = database({ noSignal: true, missingSourceTitle: true });
  await expect(sourceArticlePhoto(db, null, "article")).resolves.toBeTruthy();
  expect(db.uploads).toHaveLength(1);
  expect(sourceCoverCandidates(pageHtml.replace(page, "https://directsellingnews.com/other"), page, "DSN", undefined, true)).toEqual([]);
});
