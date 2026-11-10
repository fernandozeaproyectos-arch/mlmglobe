// Isolated PostgreSQL regression fixture; never connects to a real database.
// Optional dependency: install @electric-sql/pglite in a temporary directory and set PGLITE_MODULE to its dist/index.js.
const { PGlite } = await import(process.env['PGLITE_MODULE'] ?? '@electric-sql/pglite');
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db = new PGlite();
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA private; CREATE SCHEMA cron; CREATE SCHEMA net; CREATE SCHEMA vault;
CREATE TABLE public.watchlist_items(id uuid primary key, url text, feed_url text, content_hash text, consecutive_failures integer default 0, status text default 'active', verification_status text default 'verified', requires_subscription boolean default false, blocks_automation boolean default false, requires_credentials boolean default false, last_error text, cadence text default 'daily', next_due_at timestamptz default now());
CREATE TABLE public.monitoring_runs(watchlist_item_id uuid, started_at timestamptz, status text);
CREATE TABLE public.editorial_events(event_type text, details jsonb, occurred_at timestamptz default now());
CREATE TABLE public.articles(state text, article_language text, format text, published_at timestamptz);
CREATE TABLE cron.job(jobname text, active boolean);
CREATE TABLE vault.decrypted_secrets(name text, decrypted_secret text);
CREATE FUNCTION cron.schedule(text,text,text) RETURNS bigint LANGUAGE sql AS 'SELECT 1::bigint';
CREATE FUNCTION net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) RETURNS bigint LANGUAGE sql AS 'SELECT 1::bigint';
CREATE FUNCTION private.dispatch_rss_news_tick() RETURNS bigint LANGUAGE sql AS 'SELECT 1::bigint';
`);
await db.exec(readFileSync(new URL('../migrations/20261110000100_newsroom_failure_recovery.sql', import.meta.url),'utf8'));
const id = (i) => `00000000-0000-4000-8000-${String(i).padStart(12,'0')}`;
for (const [i,error,age,overrides] of [
 [1,'HTTP 503',420,{}],[2,'HTTP 503',30,{}],[3,'HTTP 401',420,{}],[4,'HTTP 403',420,{}],
 [5,'fetch failed',420,{status:'paused'}],[6,'HTTP 503',420,{requires_credentials:true}],
 [7,'HTTP 429',420,{}],[8,'HTTP 503',420,{verification_status:'unverified'}],
 [9,null,25,{consecutive_failures:0,next_due_at:'2099-01-01T00:00:00Z'}],
 [10,'The operation was aborted due to timeout',420,{}], [11,'HTTP 404',420,{}],
 [12,'HTTP 503',420,{blocks_automation:true}], [13,'HTTP 503',420,{requires_subscription:true}],
 [14,'HTTP 503',420,{feed_url:null}],
]) {
 const row={id:id(i),url:'https://example.com',feed_url:'https://example.com/rss',consecutive_failures:3,last_error:error,...overrides};
 await db.query(`INSERT INTO public.watchlist_items(${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map((_,j)=>'$'+(j+1)).join(',')})`,Object.values(row));
 await db.query(`INSERT INTO public.monitoring_runs VALUES ($1,now()-make_interval(mins=>$2),'failed')`,[id(i),age]);
}
const due=await db.query('SELECT id FROM public.engine_due_items(20)');
assert.deepEqual(due.rows.map(r=>r.id).sort(),[1,7,9,10].map(id).sort());
await db.query(`INSERT INTO public.monitoring_runs VALUES ($1,now(),'running')`,[id(1)]);
assert.equal((await db.query('SELECT * FROM public.engine_due_items(20,$1)',[id(1)])).rows.length,0);
const holder=id(99);
assert.equal((await db.query('SELECT public.engine_acquire_media_lease($1) AS ok',[holder])).rows[0].ok,true);
assert.equal((await db.query('SELECT public.engine_acquire_media_lease($1) AS ok',[id(100)])).rows[0].ok,false);
await db.query('SELECT public.engine_release_media_lease($1)',[id(100)]);
assert.equal((await db.query('SELECT public.engine_acquire_media_lease($1) AS ok',[id(100)])).rows[0].ok,false);
await db.query('SELECT public.engine_release_media_lease($1)',[holder]);
assert.equal((await db.query('SELECT public.engine_acquire_media_lease($1) AS ok',[id(100)])).rows[0].ok,true);
for(const role of ['anon','authenticated']) {
 assert.equal((await db.query(`SELECT has_function_privilege($1,'public.engine_acquire_media_lease(uuid)','EXECUTE') AS ok`,[role])).rows[0].ok,false);
 assert.equal((await db.query(`SELECT has_function_privilege($1,'public.engine_due_items(integer,uuid)','EXECUTE') AS ok`,[role])).rows[0].ok,false);
}
await db.exec('SELECT private.newsroom_watchdog();');
assert.equal((await db.query(`SELECT count(*)::int AS n FROM public.editorial_events WHERE event_type='NEWS_SCHEDULER_STOPPED'`)).rows[0].n,1);
await db.exec(`INSERT INTO cron.job VALUES ('mlmglobe-rss-news',true);
INSERT INTO public.editorial_events(event_type) VALUES ('NEWS_CYCLE_COMPLETED');
INSERT INTO public.articles VALUES ('published','en','news',now()-interval '7 hours');
SELECT private.newsroom_watchdog();`);
assert.equal((await db.query(`SELECT count(*)::int AS n FROM public.editorial_events WHERE event_type='NEWS_PUBLICATION_GAP'`)).rows[0].n,1);
assert.equal((await db.query(`SELECT count(*)::int AS n FROM public.editorial_events WHERE event_type='NEWS_WATCHDOG_DISPATCH'`)).rows[0].n,1);
// Activation is explicit, repeatable, requires Vault configuration and restores the named schedules.
await db.exec(`
ALTER TABLE cron.job ADD COLUMN jobid bigint GENERATED ALWAYS AS IDENTITY;
ALTER TABLE cron.job ADD COLUMN schedule text;
ALTER TABLE cron.job ADD COLUMN command text;
ALTER TABLE cron.job ADD CONSTRAINT cron_job_name_unique UNIQUE(jobname);
ALTER TABLE public.articles ADD COLUMN title text;
ALTER TABLE public.articles ADD COLUMN slug text;
DROP FUNCTION cron.schedule(text,text,text);
CREATE FUNCTION cron.schedule(job_name text, expression text, sql_command text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE job_id bigint;
BEGIN
  INSERT INTO cron.job(jobname,active,schedule,command) VALUES (job_name,true,expression,sql_command)
  ON CONFLICT(jobname) DO UPDATE SET schedule=excluded.schedule, command=excluded.command
  RETURNING jobid INTO job_id;
  RETURN job_id;
END $$;
CREATE FUNCTION cron.alter_job(job_id bigint, active boolean) RETURNS void LANGUAGE sql AS $$
  UPDATE cron.job SET active=$2 WHERE jobid=$1
$$;
`);
const activation = readFileSync(new URL('../operations/start-newsroom.sql', import.meta.url),'utf8');
await assert.rejects(db.exec(activation), /Configure engine_cron_token/);
await db.exec('ROLLBACK');
await db.query("INSERT INTO vault.decrypted_secrets VALUES ('engine_cron_token',$1)", ['test-token-for-isolated-fixture-only']);
await db.exec(activation);
await db.exec("UPDATE cron.job SET active=false");
await db.exec(activation);
const schedules = await db.query('SELECT jobname,schedule,active FROM cron.job ORDER BY jobname');
assert.deepEqual(schedules.rows, [
 {jobname:'mlmglobe-news-media',schedule:'*/10 * * * *',active:true},
 {jobname:'mlmglobe-news-watchdog',schedule:'15 * * * *',active:true},
 {jobname:'mlmglobe-rss-news',schedule:'*/30 * * * *',active:true},
]);
assert.equal((await db.query("SELECT count(*)::int AS n FROM public.editorial_events WHERE event_type='NEWSROOM_ACTIVATED'")).rows[0].n,2);
console.log('SQL checks passed: transient retry/cooldown, RSS cadence, source restrictions, active runs, independent lease, permissions, scheduler stop, publication-gap recovery, activation preconditions and repeatable indefinite schedules.');
await db.close();
