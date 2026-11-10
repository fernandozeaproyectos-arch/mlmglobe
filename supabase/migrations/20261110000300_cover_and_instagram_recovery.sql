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
