-- RSS newsroom: one authenticated check/drafting cycle at :00 and :30, all days.
-- Uses the existing database-generated Vault token; never stores a bearer in cron.job.
-- Run after deploying the zero-AI writer to the production application.
CREATE OR REPLACE FUNCTION private.dispatch_rss_news_tick() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE token text; request_id bigint;
BEGIN
  SELECT decrypted_secret INTO token FROM vault.decrypted_secrets
   WHERE name = 'engine_cron_token' LIMIT 1;
  IF token IS NULL OR length(token) < 32 THEN
    RAISE EXCEPTION 'RSS scheduler token is not configured in Vault';
  END IF;
  SELECT net.http_post(
    url := 'https://mlmglobe.lovable.app/api/public/monitor/tick',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || token),
    body := '{}'::jsonb,
    timeout_milliseconds := 240000
  ) INTO request_id;
  RETURN request_id;
END $$;
REVOKE ALL ON FUNCTION private.dispatch_rss_news_tick() FROM PUBLIC, anon, authenticated;

-- Replace only previous database jobs for this newsroom endpoint. Other tasks are unaffected.
DO $$
DECLARE old_job record;
BEGIN
  FOR old_job IN SELECT jobid FROM cron.job
    WHERE jobname = 'mlmglobe-rss-news'
       OR command LIKE '%/api/public/monitor/tick%'
  LOOP
    PERFORM cron.unschedule(old_job.jobid);
  END LOOP;
  PERFORM cron.schedule('mlmglobe-rss-news', '*/30 * * * *',
    'SELECT private.dispatch_rss_news_tick();');
END $$;
