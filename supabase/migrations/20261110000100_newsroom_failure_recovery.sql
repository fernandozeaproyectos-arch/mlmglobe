-- Deploy application first. Keep editorial gates and deliberate source/job pauses.
BEGIN;

-- Transient RSS failures recover after a six-hour circuit-breaker cooldown.
-- Login, paywall, robots/anti-bot (403), invalid sources and manual pauses stay excluded.
CREATE OR REPLACE FUNCTION public.engine_due_items(p_limit integer DEFAULT 5, p_only uuid DEFAULT NULL)
RETURNS TABLE(id uuid, url text, feed_url text, content_hash text, consecutive_failures integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT w.id, w.url, w.feed_url, w.content_hash, w.consecutive_failures
  FROM public.watchlist_items w
  WHERE w.status = 'active' AND w.verification_status = 'verified'
    AND NOT w.requires_subscription AND NOT w.blocks_automation AND NOT w.requires_credentials
    AND (
      w.consecutive_failures < 3 OR (
        w.feed_url IS NOT NULL
        AND w.last_error ~* '(HTTP (408|425|429|5[0-9]{2})\y|timeout|timed out|fetch failed|network error|ECONN|EAI_AGAIN|ENOTFOUND)'
        AND coalesce((SELECT max(r.started_at) FROM public.monitoring_runs r WHERE r.watchlist_item_id = w.id), '-infinity'::timestamptz) <= now() - interval '6 hours'
      )
    )
    AND (CASE WHEN p_only IS NOT NULL THEN w.id = p_only ELSE
      w.cadence <> 'ad_hoc' AND (
        -- RSS cadence is based on actual attempts, not a next_due_at overwritten by a normalization trigger.
        (w.feed_url IS NOT NULL AND coalesce((SELECT max(r.started_at) FROM public.monitoring_runs r WHERE r.watchlist_item_id = w.id), '-infinity'::timestamptz) <= now() - interval '20 minutes')
        OR (w.feed_url IS NULL AND w.next_due_at IS NOT NULL AND w.next_due_at <= now())
      ) END)
    AND NOT EXISTS (SELECT 1 FROM public.monitoring_runs r WHERE r.watchlist_item_id = w.id AND r.status IN ('queued','running'))
  ORDER BY coalesce((SELECT max(r.started_at) FROM public.monitoring_runs r WHERE r.watchlist_item_id = w.id), '-infinity'::timestamptz), w.id
  LIMIT LEAST(greatest(p_limit,1), 20)
$$;
REVOKE ALL ON FUNCTION public.engine_due_items(integer,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.engine_due_items(integer,uuid) TO service_role;

-- An independent media lease prevents slow providers from blocking the editorial lease.
CREATE TABLE private.news_media_lease (
  id boolean PRIMARY KEY DEFAULT true CHECK (id), holder uuid, expires_at timestamptz NOT NULL DEFAULT '-infinity'
);
INSERT INTO private.news_media_lease(id) VALUES (true);
REVOKE ALL ON private.news_media_lease FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION private.acquire_news_media_lease(p_holder uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE acquired boolean;
BEGIN
  UPDATE private.news_media_lease SET holder = p_holder, expires_at = now() + interval '10 minutes'
  WHERE id AND expires_at <= now() RETURNING true INTO acquired;
  RETURN coalesce(acquired,false);
END $$;
CREATE FUNCTION private.release_news_media_lease(p_holder uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE private.news_media_lease SET expires_at = now() WHERE id AND holder = p_holder
$$;
CREATE FUNCTION public.engine_acquire_media_lease(p_holder uuid) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.acquire_news_media_lease(p_holder) $$;
CREATE FUNCTION public.engine_release_media_lease(p_holder uuid) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.release_news_media_lease(p_holder) $$;
REVOKE ALL ON FUNCTION private.acquire_news_media_lease(uuid), private.release_news_media_lease(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.acquire_news_media_lease(uuid), private.release_news_media_lease(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.engine_acquire_media_lease(uuid), public.engine_release_media_lease(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.engine_acquire_media_lease(uuid), public.engine_release_media_lease(uuid) TO service_role;

CREATE FUNCTION private.dispatch_news_media_tick() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE token text; request_id bigint;
BEGIN
  -- Respect a deliberate pause of the newsroom schedule.
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'mlmglobe-rss-news' AND active) THEN RETURN NULL; END IF;
  SELECT decrypted_secret INTO token FROM vault.decrypted_secrets WHERE name = 'engine_cron_token' LIMIT 1;
  IF token IS NULL OR length(token) < 32 THEN RAISE EXCEPTION 'RSS scheduler token is not configured in Vault'; END IF;
  SELECT net.http_post(
    url := 'https://project--a2e40999-ca6a-43a3-b7e8-6f82df5bd230.lovable.app/api/public/news-media/tick',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || token),
    body := '{}'::jsonb, timeout_milliseconds := 240000
  ) INTO request_id;
  RETURN request_id;
END $$;
REVOKE ALL ON FUNCTION private.dispatch_news_media_tick() FROM PUBLIC, anon, authenticated;
-- Recovery watches actual publication as well as completed requests, all day.
CREATE OR REPLACE FUNCTION private.newsroom_watchdog() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE last_cycle timestamptz; last_news timestamptz; stalled boolean; publication_gap boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'mlmglobe-rss-news' AND active) THEN
    INSERT INTO public.editorial_events(event_type,details)
      VALUES ('NEWS_SCHEDULER_STOPPED',jsonb_build_object('reason','Main newsroom schedule is missing or paused; operator action required'));
    RETURN;
  END IF;
  SELECT max(occurred_at) INTO last_cycle FROM public.editorial_events WHERE event_type = 'NEWS_CYCLE_COMPLETED';
  SELECT max(published_at) INTO last_news FROM public.articles
    WHERE state = 'published' AND article_language = 'en' AND format = 'news';
  stalled := last_cycle IS NULL OR last_cycle < now() - interval '90 minutes';
  publication_gap := last_news IS NULL OR last_news < now() - interval '6 hours'
    OR (extract(hour FROM now() AT TIME ZONE 'America/Bogota') >= 18
      AND (last_news AT TIME ZONE 'America/Bogota')::date < (now() AT TIME ZONE 'America/Bogota')::date);
  IF publication_gap THEN
    INSERT INTO public.editorial_events(event_type,details)
      VALUES ('NEWS_PUBLICATION_GAP',jsonb_build_object('last_publication',last_news,'last_success',last_cycle));
  END IF;
  IF stalled OR publication_gap THEN
    PERFORM private.dispatch_rss_news_tick();
    INSERT INTO public.editorial_events(event_type,details)
      VALUES ('NEWS_WATCHDOG_DISPATCH',jsonb_build_object('last_success',last_cycle,'last_publication',last_news,
        'reason',CASE WHEN stalled THEN 'No completed news cycle in 90 minutes' ELSE 'Publication gap; retry existing eligible news queue' END));
  END IF;
END $$;
REVOKE ALL ON FUNCTION private.newsroom_watchdog() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('mlmglobe-news-media','*/10 * * * *','SELECT private.dispatch_news_media_tick();');
COMMIT;
