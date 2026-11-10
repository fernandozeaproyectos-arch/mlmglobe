import { afterEach, expect, it, vi } from "vitest";
import { encode as png } from "fast-png";
import jpeg from "jpeg-js";
import { sourceCoverCandidates, sourceImageDimensions } from "./source-photo";
import { sourceArticlePhoto, fetchSourceAsset, sourcePhotoBackfill } from "./source-photo.server";
const page = "https://directsellingnews.com/2026/11/06/plexus-celebrates-50-million-meals-donated/";
const headline = "Plexus Celebrates 50 Million Meals Donated";
const imageUrl = "https://directsellingnews.com/wp-content/uploads/plexus-meals.jpg";
const photo = png({ width: 600, height: 400, channels: 3, data: new Uint8Array(600 * 400 * 3).fill(120) });
const html = `<html><head><title>${headline}</title><meta property="og:image" content="${imageUrl}"></head><body><article><h1>${headline}</h1><p>Plexus celebrates 50 million meals donated. ${"The company describes its meal donation program and its participating employees. ".repeat(5)}</p></article></body></html>`;
afterEach(() => vi.unstubAllGlobals());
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
function database(options: { insertError?: boolean; generic?: boolean } = {}) {
  const queries: any[] = []; const uploads: any[] = []; const removes = vi.fn(async()=>({error:null}));
  const db = {
    queries,uploads,removes,
    storage:{from:()=>({upload:async (...args:any[])=>{uploads.push(args);return {error:null};},remove:removes})},
    from(table:string) {
      let action='select'; const calls:any[]=[]; queries.push({table,calls});
      const chain:any = new Proxy({}, {get(_,key){
        if(key==='then') return (resolve:any)=>{
          if(action==='insert') return resolve({error:options.insertError?{message:'write failed'}:null});
          if(action==='update') return resolve({error:null});
          if(table==='watch_signals') return resolve({data:{id:'signal',url:page,headline,watchlist_items:{label:'Direct Selling News',status:'active',verification_status:'verified'}},error:null});
          if(table==='media_assets') return resolve({data:[],error:null});
          if(table==='articles') return resolve({data:[{id:'article',title:headline,featured_image_id: options.generic===false?'real-photo':'a1b2c3d4-0000-4000-8000-000000000208'}],error:null});
          if(table==='translations') return resolve({data:[{target_article_id:'es'},{target_article_id:'pt'}],error:null});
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
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);expect(await sourcePhotoBackfill(database({generic:false}))).toEqual({source_photos:[]});expect(fetch).not.toHaveBeenCalled();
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
