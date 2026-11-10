-- After deploying branch work and applying 20261110000100_newsroom_failure_recovery.sql.
-- Run with the connected project's SQL administrator in Lovable/Supabase.
-- Explicit owner request: start now and keep checking indefinitely, every day.
BEGIN;
DO $$
BEGIN
  IF to_regprocedure('public.engine_acquire_media_lease(uuid)') IS NULL
    OR to_regprocedure('private.dispatch_rss_news_tick()') IS NULL
    OR to_regprocedure('private.newsroom_watchdog()') IS NULL
    OR to_regprocedure('private.dispatch_news_media_tick()') IS NULL THEN
    RAISE EXCEPTION 'Apply newsroom failure recovery migration before activating publication';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'engine_cron_token' AND length(decrypted_secret) >= 32) THEN
    RAISE EXCEPTION 'Configure engine_cron_token in Vault before activating publication';
  END IF;
END $$;

-- pg_cron replaces the named jobs; no duplicates and no end date.
SELECT cron.schedule('mlmglobe-rss-news', '*/30 * * * *', 'SELECT private.dispatch_rss_news_tick();');
SELECT cron.schedule('mlmglobe-news-watchdog', '15 * * * *', 'SELECT private.newsroom_watchdog();');
SELECT cron.schedule('mlmglobe-news-media', '*/10 * * * *', 'SELECT private.dispatch_news_media_tick();');
DO $$
DECLARE j record;
BEGIN
  FOR j IN SELECT jobid FROM cron.job WHERE jobname IN ('mlmglobe-rss-news','mlmglobe-news-watchdog','mlmglobe-news-media') LOOP
    PERFORM cron.alter_job(j.jobid, active := true);
  END LOOP;
END $$;
INSERT INTO public.editorial_events(event_type,details)
VALUES ('NEWSROOM_ACTIVATED', jsonb_build_object('timezone','America/Bogota','cadence_minutes',30,'end_date',NULL,'ai_calls',0));
SELECT private.dispatch_rss_news_tick() AS immediate_news_request_id;
COMMIT;

-- A request ID confirms dispatch only; verify its HTTP result and actual publication separately.
SELECT jobname, schedule, active FROM cron.job
WHERE jobname IN ('mlmglobe-rss-news','mlmglobe-news-watchdog','mlmglobe-news-media');
SELECT title, article_language, slug, published_at FROM public.articles
WHERE state='published' AND format='news'
ORDER BY published_at DESC NULLS LAST LIMIT 12;
