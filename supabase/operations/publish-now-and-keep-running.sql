-- Run after deploying the current work branch, in the connected Lovable Cloud SQL editor.
-- Uses the existing private dispatcher and Vault credential. No credentials are returned.
-- Explicit owner instruction: publish available source news now and keep checking every day.
BEGIN;
SELECT cron.schedule('mlmglobe-rss-news', '*/30 * * * *', 'SELECT private.dispatch_rss_news_tick();');
SELECT cron.schedule('mlmglobe-news-watchdog', '15 * * * *', 'SELECT private.newsroom_watchdog();');
DO $$
DECLARE job record;
BEGIN
  FOR job IN SELECT jobid FROM cron.job WHERE jobname IN ('mlmglobe-rss-news','mlmglobe-news-watchdog') LOOP
    PERFORM cron.alter_job(job.jobid, active := true);
  END LOOP;
END $$;
SELECT private.dispatch_rss_news_tick() AS immediate_request_id;
COMMIT;
SELECT jobname, schedule, active FROM cron.job
WHERE jobname IN ('mlmglobe-rss-news','mlmglobe-news-watchdog');
-- Dispatch is asynchronous; a request ID is not proof that articles were published.
-- Source dates are preserved. This does not backdate old stories or invent today's news.
