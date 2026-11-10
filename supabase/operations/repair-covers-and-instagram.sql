-- ONE-TIME ACTIVATION: deploy the matching application revision, then run this whole file in Lovable Cloud SQL editor.
-- Bundles the newsroom, original-cover and durable-posting migrations, plus the owner-authorized restart.
-- No secret values, Lovable chat or model calls are required.
BEGIN;
-- Deploy application first. Keep editorial gates and deliberate source/job pauses.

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
CREATE TABLE IF NOT EXISTS private.news_media_lease (
  id boolean PRIMARY KEY DEFAULT true CHECK (id), holder uuid, expires_at timestamptz NOT NULL DEFAULT '-infinity'
);
INSERT INTO private.news_media_lease(id) VALUES (true) ON CONFLICT(id) DO NOTHING;
REVOKE ALL ON private.news_media_lease FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION private.acquire_news_media_lease(p_holder uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE acquired boolean;
BEGIN
  UPDATE private.news_media_lease SET holder = p_holder, expires_at = now() + interval '10 minutes'
  WHERE id AND expires_at <= now() RETURNING true INTO acquired;
  RETURN coalesce(acquired,false);
END $$;
CREATE OR REPLACE FUNCTION private.release_news_media_lease(p_holder uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE private.news_media_lease SET expires_at = now() WHERE id AND holder = p_holder
$$;
CREATE OR REPLACE FUNCTION public.engine_acquire_media_lease(p_holder uuid) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.acquire_news_media_lease(p_holder) $$;
CREATE OR REPLACE FUNCTION public.engine_release_media_lease(p_holder uuid) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.release_news_media_lease(p_holder) $$;
REVOKE ALL ON FUNCTION private.acquire_news_media_lease(uuid), private.release_news_media_lease(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.acquire_news_media_lease(uuid), private.release_news_media_lease(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.engine_acquire_media_lease(uuid), public.engine_release_media_lease(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.engine_acquire_media_lease(uuid), public.engine_release_media_lease(uuid) TO service_role;

CREATE OR REPLACE FUNCTION private.dispatch_news_media_tick() RETURNS bigint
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

-- Owner instruction: use the original article cover with attribution, never an invented category graphic.
-- Editorial source use is explicit and distinct from ownership, a CC license, or press-license confirmation.
ALTER TYPE public.image_rights_status ADD VALUE IF NOT EXISTS 'editorial_source';

CREATE OR REPLACE FUNCTION private.media_publication_problems(p_media uuid, p_lang public.article_language, p_alt_override text DEFAULT NULL)
RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.media_assets; b text[] := '{}'; provenance jsonb;
BEGIN
  SELECT * INTO m FROM public.media_assets WHERE id = p_media;
  IF NOT FOUND THEN RETURN ARRAY['image_missing']; END IF;
  IF m.rights_status::text NOT IN ('owned','licensed','official_press_confirmed','editorial_source') THEN b := b || 'image_rights_not_confirmed'::text; END IF;
  IF btrim(coalesce(m.image_source,'')) = '' THEN b := b || 'image_source_missing'::text; END IF;
  IF m.rights_status::text IN ('licensed','official_press_confirmed','editorial_source') AND btrim(coalesce(m.credit,'')) = '' THEN b := b || 'image_credit_missing'::text; END IF;
  IF m.rights_status::text = 'editorial_source' THEN
    BEGIN provenance := m.rights_internal_notes::jsonb; EXCEPTION WHEN others THEN provenance := '{}'::jsonb; END;
    IF provenance->>'provider' IS DISTINCT FROM 'article_source'
      OR coalesce(provenance->>'signal_id','') = ''
      OR coalesce(provenance->>'original_url','') !~ '^https://'
      OR coalesce(provenance->>'source_page','') !~ '^https://'
      OR coalesce(provenance->>'sha256','') !~ '^[0-9a-f]{64}$' THEN
      b := b || 'image_source_provenance_missing'::text;
    END IF;
  END IF;
  IF btrim(coalesce(p_alt_override, CASE p_lang::text WHEN 'en' THEN m.alt_en WHEN 'pt' THEN m.alt_pt ELSE m.alt_es END,'')) = '' THEN b := b || 'image_alt_missing'::text; END IF;
  IF m.processing_status <> 'ready' THEN b := b || 'image_processing_pending'::text; END IF;
  IF NOT (coalesce(m.variants,'{}'::jsonb) ? 'article' AND m.variants ? 'card' AND m.variants ? 'social') THEN b := b || 'image_variants_missing'::text; END IF;
  RETURN b;
END $$;

CREATE OR REPLACE FUNCTION private.guard_real_news_cover() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.media_assets;
BEGIN
  IF NEW.nature::text <> 'editorial' OR NEW.format::text <> 'news' OR NEW.state::text NOT IN ('published','corrected') THEN RETURN NEW; END IF;
  -- Do not interrupt existing stories while they are repaired; enforce every new publication or changed cover.
  IF TG_OP = 'UPDATE' AND OLD.state::text IN ('published','corrected') AND NEW.featured_image_id IS NOT DISTINCT FROM OLD.featured_image_id THEN RETURN NEW; END IF;
  SELECT * INTO m FROM public.media_assets WHERE id = NEW.featured_image_id;
  IF NOT FOUND OR m.id::text ~ '^a1b2c3d4-0000-4000-8000-000000000(001|002|2[0-9][0-9])$'
    OR coalesce(m.rights_internal_notes,'') ~ '"provider"[[:space:]]*:[[:space:]]*"(wikimedia_commons|openverse)"'
    OR m.mime_type NOT IN ('image/jpeg','image/png','image/webp')
    OR coalesce(m.width,0) < 400 OR coalesce(m.height,0) < 240 THEN
    RAISE EXCEPTION 'News requires its real article photograph; generic and illustrative covers are not allowed';
  END IF;
  IF cardinality(private.media_publication_problems(m.id,NEW.article_language,NULL)) > 0 THEN
    RAISE EXCEPTION 'News cover is not ready or lacks required provenance';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_real_news_cover() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS articles_real_news_cover ON public.articles;
CREATE TRIGGER articles_real_news_cover BEFORE INSERT OR UPDATE OF state, featured_image_id ON public.articles
FOR EACH ROW EXECUTE FUNCTION private.guard_real_news_cover();

-- Root recovery: whole-archive original covers, durable Instagram attempts and independent schedules.
CREATE OR REPLACE FUNCTION private.media_publication_problems(p_media uuid, p_lang public.article_language, p_alt_override text DEFAULT NULL)
RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE m public.media_assets; b text[] := '{}'; provenance jsonb;
BEGIN
  SELECT * INTO m FROM public.media_assets WHERE id = p_media;
  IF NOT FOUND THEN RETURN ARRAY['image_missing']; END IF;
  IF m.rights_status::text NOT IN ('owned','licensed','official_press_confirmed','editorial_source') THEN b := b || 'image_rights_not_confirmed'::text; END IF;
  IF btrim(coalesce(m.image_source,'')) = '' THEN b := b || 'image_source_missing'::text; END IF;
  IF m.rights_status::text IN ('licensed','official_press_confirmed','editorial_source') AND btrim(coalesce(m.credit,'')) = '' THEN b := b || 'image_credit_missing'::text; END IF;
  IF m.rights_status::text = 'editorial_source' THEN
    BEGIN provenance := m.rights_internal_notes::jsonb; EXCEPTION WHEN others THEN provenance := '{}'::jsonb; END;
    IF provenance->>'provider' IS DISTINCT FROM 'article_source'
      OR (coalesce(provenance->>'signal_id','') = '' AND coalesce(provenance->>'article_id','') = '')
      OR coalesce(provenance->>'original_url','') !~ '^https://'
      OR coalesce(provenance->>'source_page','') !~ '^https://'
      OR coalesce(provenance->>'sha256','') !~ '^[0-9a-f]{64}$' THEN
      b := b || 'image_source_provenance_missing'::text;
    END IF;
  END IF;
  IF btrim(coalesce(p_alt_override, CASE p_lang::text WHEN 'en' THEN m.alt_en WHEN 'pt' THEN m.alt_pt ELSE m.alt_es END,'')) = '' THEN b := b || 'image_alt_missing'::text; END IF;
  IF m.processing_status <> 'ready' THEN b := b || 'image_processing_pending'::text; END IF;
  IF NOT (coalesce(m.variants,'{}'::jsonb) ? 'article' AND m.variants ? 'card' AND m.variants ? 'social') THEN b := b || 'image_variants_missing'::text; END IF;
  RETURN b;
END $$;

ALTER TABLE public.social_packages ADD COLUMN IF NOT EXISTS feed_container_id text;
ALTER TABLE public.social_packages ADD COLUMN IF NOT EXISTS source_media_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL;
ALTER TABLE public.social_packages ADD COLUMN IF NOT EXISTS posting_started_at timestamptz;
ALTER TABLE public.social_packages ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz;
CREATE INDEX IF NOT EXISTS social_packages_retry_due_idx ON public.social_packages(status,next_attempt_at) WHERE ig_feed_id IS NULL;

CREATE OR REPLACE FUNCTION public.tg_social_packages_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF NOT EXISTS (SELECT 1 FROM public.articles a WHERE a.id = NEW.article_id AND a.state::text IN ('published','corrected')) THEN
    RAISE EXCEPTION 'social package requires a published article';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'posted' AND NOT public.is_privileged_context() THEN RAISE EXCEPTION 'posted packages are locked'; END IF;
  IF NEW.status = 'approved' AND (NEW.feed_path IS NULL OR NEW.story_path IS NULL OR NEW.approved_by IS NULL) THEN RAISE EXCEPTION 'approval requires both images and an approver'; END IF;
  IF NEW.status IN ('posting','posted') AND NOT public.is_privileged_context() THEN RAISE EXCEPTION 'only the posting service can set this status'; END IF;
  RETURN NEW;
END $$;

-- Preserve package identity and attempt/container history when a cover is replaced.
CREATE OR REPLACE FUNCTION private.social_cancel_for_article() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.title IS DISTINCT FROM OLD.title OR NEW.dek IS DISTINCT FROM OLD.dek OR NEW.slug IS DISTINCT FROM OLD.slug
     OR NEW.featured_image_id IS DISTINCT FROM OLD.featured_image_id OR NEW.state IS DISTINCT FROM OLD.state THEN
    DELETE FROM public.social_packages WHERE article_id=NEW.id AND status NOT IN ('posted','posting') AND attempts=0 AND feed_container_id IS NULL;
    IF NEW.state::text IN ('published','corrected') THEN
      UPDATE public.social_packages SET status='needs_images',feed_path=NULL,story_path=NULL,approved_by=NULL,approved_at=NULL,
        source_media_id=NULL,next_attempt_at=NULL,last_error='Article changed; rebuild images and reconcile the previous attempt'
      WHERE article_id=NEW.id AND status NOT IN ('posted','posting');
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION private.social_cancel_for_media() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.variants IS DISTINCT FROM OLD.variants OR NEW.processing_status IS DISTINCT FROM OLD.processing_status THEN
    DELETE FROM public.social_packages p USING public.articles a WHERE p.article_id=a.id AND a.featured_image_id=NEW.id
      AND p.status NOT IN ('posted','posting') AND p.attempts=0 AND p.feed_container_id IS NULL;
    UPDATE public.social_packages p SET status='needs_images',feed_path=NULL,story_path=NULL,approved_by=NULL,approved_at=NULL,
      source_media_id=NULL,next_attempt_at=NULL,last_error='Source image changed; reconcile the previous attempt'
    FROM public.articles a WHERE p.article_id=a.id AND a.featured_image_id=NEW.id AND a.state::text IN ('published','corrected') AND p.status NOT IN ('posted','posting');
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.social_recover_stale_posts() RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE recovered integer;
BEGIN
  WITH recovered AS (
    UPDATE public.social_packages p SET
      status = CASE WHEN p.ig_feed_id IS NULL THEN 'failed' ELSE 'posted' END,
      attempts = greatest(p.attempts,1),
      next_attempt_at = CASE WHEN p.ig_feed_id IS NULL THEN now() ELSE NULL END,
      last_error = CASE WHEN p.ig_feed_id IS NULL THEN 'Interrupted attempt recovered; reconcile Instagram before retrying' ELSE p.last_error END
    WHERE ((p.status IN ('posting','failed') AND p.ig_feed_id IS NOT NULL) OR (p.status = 'posting' AND coalesce(p.posting_started_at,p.updated_at) < now() - interval '15 minutes'))
      AND EXISTS (SELECT 1 FROM public.articles a WHERE a.id = p.article_id AND a.state::text IN ('published','corrected'))
    RETURNING p.id,p.ig_feed_id
  )
  INSERT INTO public.social_post_log(package_id,action,detail)
  SELECT id,'interrupted_attempt_recovered',jsonb_build_object('has_feed_id',ig_feed_id IS NOT NULL) FROM recovered;
  GET DIAGNOSTICS recovered = ROW_COUNT;
  RETURN recovered;
END $$;
REVOKE ALL ON FUNCTION public.social_recover_stale_posts() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.social_recover_stale_posts() TO service_role;

CREATE TABLE IF NOT EXISTS private.news_media_lease (
  id boolean PRIMARY KEY DEFAULT true CHECK (id), holder uuid, expires_at timestamptz NOT NULL DEFAULT '-infinity'
);
INSERT INTO private.news_media_lease(id) VALUES (true) ON CONFLICT(id) DO NOTHING;
REVOKE ALL ON private.news_media_lease FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION private.acquire_news_media_lease(p_holder uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE acquired boolean;
BEGIN
  UPDATE private.news_media_lease SET holder=p_holder,expires_at=now()+interval '10 minutes' WHERE id AND expires_at<=now() RETURNING true INTO acquired;
  RETURN coalesce(acquired,false);
END $$;
CREATE OR REPLACE FUNCTION private.release_news_media_lease(p_holder uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ UPDATE private.news_media_lease SET expires_at=now() WHERE id AND holder=p_holder $$;
CREATE OR REPLACE FUNCTION public.engine_acquire_media_lease(p_holder uuid) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.acquire_news_media_lease(p_holder) $$;
CREATE OR REPLACE FUNCTION public.engine_release_media_lease(p_holder uuid) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.release_news_media_lease(p_holder) $$;
REVOKE ALL ON FUNCTION private.acquire_news_media_lease(uuid),private.release_news_media_lease(uuid),public.engine_acquire_media_lease(uuid),public.engine_release_media_lease(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.acquire_news_media_lease(uuid),private.release_news_media_lease(uuid),public.engine_acquire_media_lease(uuid),public.engine_release_media_lease(uuid) TO service_role;

-- Reuse the actual authenticated newsroom backend and Vault credential; never the public site's guessed URL.
CREATE OR REPLACE FUNCTION private.dispatch_publishing_tick(p_endpoint text) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE token text; base text; request_id bigint;
BEGIN
  IF p_endpoint='news-media' AND EXISTS (SELECT 1 FROM (SELECT occurred_at,details FROM public.editorial_events WHERE event_type='NEWS_MEDIA_CYCLE' ORDER BY occurred_at DESC LIMIT 1) last_run WHERE last_run.occurred_at>now()-interval '10 minutes' AND last_run.details->'photos'->>'complete'='true') THEN RETURN NULL; END IF;
  IF p_endpoint NOT IN ('news-media','social') THEN RAISE EXCEPTION 'Unsupported publishing endpoint'; END IF;
  SELECT decrypted_secret INTO token FROM vault.decrypted_secrets WHERE name='engine_cron_token' LIMIT 1;
  IF token IS NULL OR length(token)<32 THEN RAISE EXCEPTION 'Newsroom cron credential is missing'; END IF;
  base := (regexp_match(pg_get_functiondef('private.dispatch_rss_news_tick()'::regprocedure),'https://[^''[:space:]]+/api/public/monitor/tick'))[1];
  IF base IS NULL THEN RAISE EXCEPTION 'Cannot determine the authenticated newsroom backend'; END IF;
  SELECT net.http_post(url:=replace(base,'/monitor/tick','/'||p_endpoint||'/tick'),
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||token),
    body:='{}'::jsonb,timeout_milliseconds:=240000) INTO request_id;
  RETURN request_id;
END $$;
CREATE OR REPLACE FUNCTION private.dispatch_news_media_tick() RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT private.dispatch_publishing_tick('news-media') $$;
CREATE OR REPLACE FUNCTION private.dispatch_social_tick() RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT private.dispatch_publishing_tick('social') $$;
REVOKE ALL ON FUNCTION private.dispatch_publishing_tick(text),private.dispatch_news_media_tick(),private.dispatch_social_tick() FROM PUBLIC,anon,authenticated;

-- No end date. The media job repairs up to twenty news families per time-bounded run; the Instagram job posts at most one package.
SELECT cron.schedule('mlmglobe-news-media','*/2 * * * *','SELECT private.dispatch_news_media_tick();');
SELECT cron.schedule('mlmglobe-instagram','*/30 * * * *','SELECT private.dispatch_social_tick();');

-- The owner explicitly requested that Instagram resume and the whole cover archive be repaired.
DO $$
DECLARE j record;
BEGIN
  FOR j IN SELECT jobid FROM cron.job WHERE jobname <> 'mlmglobe-instagram'
    AND (command LIKE '%/api/public/social/tick%' OR command LIKE '%private.dispatch_social_tick()%') LOOP
    PERFORM cron.alter_job(j.jobid, active:=false);
  END LOOP;
  FOR j IN SELECT jobid FROM cron.job WHERE jobname IN ('mlmglobe-news-media','mlmglobe-instagram') LOOP
    PERFORM cron.alter_job(j.jobid, active:=true);
  END LOOP;
END $$;
UPDATE public.social_settings SET auto_post=true,paused=false,consecutive_failures=0,updated_at=now() WHERE id=1;
UPDATE public.social_packages p SET next_attempt_at=now()
WHERE p.status IN ('approved','failed') AND p.ig_feed_id IS NULL AND p.approved_by IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.articles a WHERE a.id=p.article_id AND a.state::text IN ('published','corrected'));
SELECT public.social_recover_stale_posts();
INSERT INTO public.social_post_log(action,detail) VALUES('recovery_enabled',jsonb_build_object('reason','Owner requested full cover repair and Instagram restart','version','publishing-recovery-v2'));
NOTIFY pgrst, 'reload schema';
COMMIT;

-- This result contains no credentials. Request IDs are dispatch receipts, not proof of a published post.
WITH requests AS (
  SELECT private.dispatch_news_media_tick() AS covers_request,private.dispatch_social_tick() AS instagram_request
)
SELECT jsonb_build_object(
  'covers_request',requests.covers_request,
  'instagram_request',requests.instagram_request,
  'settings',(SELECT jsonb_build_object('auto_post',auto_post,'paused',paused,'consecutive_failures',consecutive_failures) FROM public.social_settings WHERE id=1),
  'queued_posts',(SELECT count(*) FROM public.social_packages WHERE status IN ('approved','failed') AND ig_feed_id IS NULL),
  'latest_published_post',(SELECT max(posted_at) FROM public.social_packages WHERE ig_feed_id IS NOT NULL),
  'jobs',(SELECT jsonb_agg(jsonb_build_object('name',jobname,'schedule',schedule,'active',active)) FROM cron.job WHERE jobname IN ('mlmglobe-news-media','mlmglobe-instagram'))
) AS recovery_status FROM requests;
