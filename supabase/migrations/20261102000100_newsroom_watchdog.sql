-- Indefinite recovery for a scheduled newsroom that has stopped reaching the application.
-- Keep the main */30 job and its Vault token; never bypass a manually disabled job or editorial checks.
BEGIN;
CREATE OR REPLACE FUNCTION private.newsroom_watchdog() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE last_cycle timestamptz; last_news timestamptz; stalled boolean; day_gap boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'mlmglobe-rss-news' AND active) THEN
    RETURN; -- respect a deliberate scheduler pause; activation is a separate deployment step
  END IF;
  SELECT max(occurred_at) INTO last_cycle FROM public.editorial_events WHERE event_type = 'NEWS_CYCLE_COMPLETED';
  SELECT max(published_at) INTO last_news FROM public.articles
    WHERE state = 'published' AND article_language = 'en' AND format = 'news';
  stalled := last_cycle IS NULL OR last_cycle < now() - interval '90 minutes';
  day_gap := extract(hour FROM now() AT TIME ZONE 'America/Bogota') >= 18
    AND (last_news IS NULL OR (last_news AT TIME ZONE 'America/Bogota')::date < (now() AT TIME ZONE 'America/Bogota')::date);
  IF stalled OR day_gap THEN
    PERFORM private.dispatch_rss_news_tick();
    INSERT INTO public.editorial_events(event_type,details)
      VALUES ('NEWS_WATCHDOG_DISPATCH',jsonb_build_object('last_success',last_cycle,'reason',CASE WHEN stalled THEN 'No completed news cycle in 90 minutes' ELSE 'No EN news published today (America/Bogota)' END));
  END IF;
END $$;
REVOKE ALL ON FUNCTION private.newsroom_watchdog() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('mlmglobe-news-watchdog','15 * * * *','SELECT private.newsroom_watchdog();');
COMMIT;
