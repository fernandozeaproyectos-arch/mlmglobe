// Isolated PostgreSQL fixture. Optional PGLITE_MODULE points to an external PGlite installation.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { PGlite } = await import(process.env['PGLITE_MODULE'] ?? '@electric-sql/pglite');
const db = new PGlite();
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA private;
CREATE TYPE public.image_rights_status AS ENUM ('owned','licensed','official_press_confirmed','rights_not_confirmed');
CREATE TYPE public.article_language AS ENUM ('en','es','pt');
CREATE TABLE public.media_assets(id uuid PRIMARY KEY, rights_status public.image_rights_status, image_source text, credit text, rights_internal_notes text, alt_en text, alt_es text, alt_pt text, processing_status text, variants jsonb, mime_type text, width int, height int);
CREATE TABLE public.articles(id uuid PRIMARY KEY, nature text, format text, state text, article_language public.article_language, featured_image_id uuid, title text);
`);
const generic='a1b2c3d4-0000-4000-8000-000000000208';
const real='00000000-0000-4000-8000-000000000001';
const stock='00000000-0000-4000-8000-000000000002';
const note={provider:'article_source',signal_id:'signal',source_page:'https://directsellingnews.com/news',original_url:'https://directsellingnews.com/photo.jpg',sha256:'a'.repeat(64)};
const variants=JSON.stringify({article:{path:'article.jpg'},card:{path:'article.jpg'},social:{path:'article.jpg'}});
for(const [id,provider] of [[generic,'owned'],[real,'owned'],[stock,'licensed']]) {
 await db.query(`INSERT INTO public.media_assets VALUES ($1,$2,'https://directsellingnews.com/news','Direct Selling News',$3,'Photo','Foto','Foto','ready',$4,'image/jpeg',1200,800)`,[id,provider,JSON.stringify(id===stock?{provider:'wikimedia_commons'}:note),variants]);
}
await db.query(`INSERT INTO public.articles VALUES ('00000000-0000-4000-8000-000000000010','editorial','news','published','en',$1,'Existing news')`,[generic]);
await db.exec(readFileSync(new URL('../migrations/20261110000200_original_source_covers.sql',import.meta.url),'utf8'));
await db.query(`UPDATE public.media_assets SET rights_status='editorial_source' WHERE id=$1`,[real]);
assert.deepEqual((await db.query(`SELECT private.media_publication_problems($1,'en',NULL) AS blockers`,[real])).rows[0].blockers,[]);
await assert.rejects(db.query(`INSERT INTO public.articles VALUES ('00000000-0000-4000-8000-000000000011','editorial','news','published','en',$1,'Generic cover')`,[generic]),/real article photograph/);
await assert.rejects(db.query(`INSERT INTO public.articles VALUES ('00000000-0000-4000-8000-000000000012','editorial','news','published','en',$1,'Stock illustration')`,[stock]),/real article photograph/);
await assert.rejects(db.exec(`INSERT INTO public.articles VALUES ('00000000-0000-4000-8000-000000000013','editorial','news','published','en',NULL,'No cover')`),/real article photograph/);
await db.query(`UPDATE public.articles SET title='Same published story, no replacement graphic' WHERE id='00000000-0000-4000-8000-000000000010'`);
await db.query(`UPDATE public.articles SET featured_image_id=$1 WHERE id='00000000-0000-4000-8000-000000000010'`,[real]);
await db.query(`INSERT INTO public.articles VALUES ('00000000-0000-4000-8000-000000000014','editorial','news','published','en',$1,'Real source photo')`,[real]);
await db.query(`UPDATE public.media_assets SET rights_internal_notes='{}' WHERE id=$1`,[real]);
assert.ok((await db.query(`SELECT private.media_publication_problems($1,'en',NULL) AS blockers`,[real])).rows[0].blockers.includes('image_source_provenance_missing'));
await assert.rejects(db.query(`INSERT INTO public.articles VALUES ('00000000-0000-4000-8000-000000000015','editorial','news','published','en',$1,'Missing provenance')`,[real]),/lacks required provenance/);
await db.query(`UPDATE public.media_assets SET rights_internal_notes=$2, rights_status='rights_not_confirmed' WHERE id=$1`,[real,JSON.stringify(note)]);
assert.ok((await db.query(`SELECT private.media_publication_problems($1,'en',NULL) AS blockers`,[real])).rows[0].blockers.includes('image_rights_not_confirmed'));
console.log('SQL checks passed: original-source provenance, no generic/stock/missing covers on publication, existing-article repair, unchanged rights-not-confirmed checks.');
await db.close();
