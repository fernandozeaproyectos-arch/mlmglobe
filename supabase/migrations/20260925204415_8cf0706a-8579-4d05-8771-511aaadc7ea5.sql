-- 1. Lease helpers: privileged code lives only in private; public wrappers are SECURITY INVOKER, service_role only.
DROP FUNCTION IF EXISTS public.acquire_monitor_lease(uuid,integer);
DROP FUNCTION IF EXISTS public.release_monitor_lease(uuid);
CREATE OR REPLACE FUNCTION private.acquire_monitor_lease(p_holder uuid, p_seconds integer DEFAULT 240)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE ok boolean;
BEGIN
  UPDATE private.monitor_lease SET holder = p_holder, expires_at = now() + make_interval(secs => LEAST(p_seconds, 600))
  WHERE id AND (expires_at < now() OR holder = p_holder) RETURNING true INTO ok;
  UPDATE public.monitoring_runs SET status='failed', completed_at=now(), error_message=coalesce(error_message,'timed out')
  WHERE status IN ('queued','running') AND started_at < now() - interval '15 minutes';
  RETURN coalesce(ok,false);
END $$;
CREATE OR REPLACE FUNCTION private.release_monitor_lease(p_holder uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE private.monitor_lease SET expires_at = now() WHERE id AND holder = p_holder $$;
REVOKE ALL ON FUNCTION private.acquire_monitor_lease(uuid,integer), private.release_monitor_lease(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.acquire_monitor_lease(uuid,integer), private.release_monitor_lease(uuid) TO service_role;
CREATE FUNCTION public.engine_acquire_lease(p_holder uuid, p_seconds integer DEFAULT 240) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.acquire_monitor_lease(p_holder, p_seconds) $$;
CREATE FUNCTION public.engine_release_lease(p_holder uuid) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.release_monitor_lease(p_holder) $$;
REVOKE ALL ON FUNCTION public.engine_acquire_lease(uuid,integer), public.engine_release_lease(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.engine_acquire_lease(uuid,integer), public.engine_release_lease(uuid) TO service_role;

-- 2. Configuration fields
ALTER TABLE public.watchlist_items ADD COLUMN IF NOT EXISTS requires_credentials boolean NOT NULL DEFAULT false;
UPDATE public.watchlist_items SET requires_credentials = true WHERE requires_subscription AND NOT requires_credentials;
ALTER TABLE public.watch_signals
  ADD COLUMN IF NOT EXISTS relevance_label text CHECK (relevance_label IN ('relevant','low')),
  ADD COLUMN IF NOT EXISTS relevance_explanation text;
ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS seo_title text CHECK (seo_title IS NULL OR char_length(seo_title) BETWEEN 1 AND 70),
  ADD COLUMN IF NOT EXISTS seo_description text CHECK (seo_description IS NULL OR char_length(seo_description) BETWEEN 1 AND 170);
GRANT SELECT (seo_title, seo_description), INSERT (seo_title, seo_description), UPDATE (seo_title, seo_description) ON public.articles TO authenticated;

-- 3. Eligibility (scheduled + manual)
CREATE OR REPLACE FUNCTION public.engine_due_items(p_limit integer DEFAULT 5, p_only uuid DEFAULT NULL)
RETURNS TABLE(id uuid, url text, feed_url text, content_hash text, consecutive_failures integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT w.id, w.url, w.feed_url, w.content_hash, w.consecutive_failures
  FROM public.watchlist_items w
  WHERE w.status = 'active' AND NOT w.requires_subscription AND NOT w.blocks_automation AND NOT w.requires_credentials
    AND w.consecutive_failures < 3
    AND (CASE WHEN p_only IS NOT NULL THEN w.id = p_only
         ELSE w.verification_status = 'verified' AND w.cadence <> 'ad_hoc' AND w.next_due_at IS NOT NULL AND w.next_due_at <= now() END)
    AND NOT EXISTS (SELECT 1 FROM public.monitoring_runs r WHERE r.watchlist_item_id = w.id AND r.status IN ('queued','running'))
  ORDER BY w.next_due_at NULLS FIRST, w.id
  LIMIT LEAST(greatest(p_limit,1), 20)
$$;

-- 4. Atomic run recording: dedup, evidence merge, low-relevance labelling. Never touches articles.
CREATE OR REPLACE FUNCTION public.engine_record_run(p_item uuid, p_run uuid, p_items jsonb, p_content_hash text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE it jsonb; fresh jsonb := '[]'::jsonb; seen text[] := '{}'; sid uuid; chk uuid;
  n_found int := coalesce(jsonb_array_length(p_items),0); n_new int := 0; n_dup int := 0; n_low int := 0;
BEGIN
  FOR it IN SELECT * FROM jsonb_array_elements(coalesce(p_items,'[]'::jsonb)) LOOP
    IF it->>'fingerprint' = ANY(seen) OR EXISTS (SELECT 1 FROM public.watch_signals s WHERE s.fingerprint = it->>'fingerprint') THEN
      n_dup := n_dup + 1; CONTINUE;
    END IF;
    seen := seen || (it->>'fingerprint');
    SELECT s.id INTO sid FROM public.watch_signals s
     WHERE s.observed_at > now() - interval '14 days' AND public.normalize_headline(s.headline) = public.normalize_headline(it->>'title')
     ORDER BY s.observed_at LIMIT 1;
    IF sid IS NOT NULL THEN
      INSERT INTO public.signal_evidence(signal_id, watchlist_item_id, url, headline)
      VALUES (sid, p_item, it->>'url', it->>'title') ON CONFLICT (signal_id, url) DO NOTHING;
      n_dup := n_dup + 1; CONTINUE;
    END IF;
    fresh := fresh || jsonb_build_array(it);
  END LOOP;

  INSERT INTO public.watch_checks(watchlist_item_id, result, notes)
  VALUES (p_item, CASE WHEN jsonb_array_length(fresh) > 0 THEN 'findings' ELSE 'no_findings' END::public.watch_check_result,
          'Automated run ' || p_run) RETURNING id INTO chk;

  FOR it IN SELECT * FROM jsonb_array_elements(fresh) LOOP
    INSERT INTO public.watch_signals(watch_check_id, watchlist_item_id, headline, url, summary, source_excerpt, fingerprint,
      relevance_score, relevance_label, relevance_explanation, ingest_channel, observed_at, entity_suggestions, company_id, country_id)
    VALUES (chk, p_item, left(it->>'title',500), it->>'url', nullif(left(it->>'text',600),''), nullif(it->>'text',''), it->>'fingerprint',
      (it->>'score')::int, CASE WHEN (it->>'score')::int >= 12 THEN 'relevant' ELSE 'low' END, it->>'explanation',
      coalesce(it->>'channel','monitor'), coalesce((it->>'observed_at')::timestamptz, now()),
      coalesce(it->'entities','{}'::jsonb), nullif(it->>'company_id','')::uuid, nullif(it->>'country_id','')::uuid)
    RETURNING id INTO sid;
    INSERT INTO public.signal_evidence(signal_id, watchlist_item_id, url, headline) VALUES (sid, p_item, it->>'url', it->>'title');
    n_new := n_new + 1;
    IF (it->>'score')::int < 12 THEN n_low := n_low + 1; END IF;
  END LOOP;

  UPDATE public.watchlist_items SET last_success_at = now(), last_error = NULL, consecutive_failures = 0,
    content_hash = coalesce(p_content_hash, content_hash),
    items_detected = (SELECT count(*) FROM public.watch_signals s WHERE s.watchlist_item_id = p_item)
  WHERE id = p_item;
  UPDATE public.monitoring_runs SET status = 'completed', completed_at = now(), items_found = n_found,
    new_items = n_new - n_low, irrelevant_items = n_low, duplicates = n_dup
  WHERE id = p_run;
  RETURN jsonb_build_object('check_id', chk, 'items_found', n_found, 'new_items', n_new - n_low, 'irrelevant_items', n_low, 'duplicates', n_dup);
END $$;

CREATE OR REPLACE FUNCTION public.engine_record_failure(p_item uuid, p_run uuid, p_message text)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE f int;
BEGIN
  INSERT INTO public.watch_checks(watchlist_item_id, result, notes, error_message)
  VALUES (p_item, 'error', 'Automated run ' || p_run, left(coalesce(p_message,'unknown error'),500));
  UPDATE public.watchlist_items SET last_error = left(p_message,500), consecutive_failures = consecutive_failures + 1
  WHERE id = p_item RETURNING consecutive_failures INTO f;
  UPDATE public.monitoring_runs SET status='failed', completed_at=now(), errors = errors + 1, error_message = left(p_message,500) WHERE id = p_run;
  RETURN f;
END $$;
REVOKE ALL ON FUNCTION public.engine_due_items(integer,uuid), public.engine_record_run(uuid,uuid,jsonb,text), public.engine_record_failure(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.engine_due_items(integer,uuid), public.engine_record_run(uuid,uuid,jsonb,text), public.engine_record_failure(uuid,uuid,text) TO service_role;

-- 5. Atomic AI draft creation as the calling user (RLS + convert_signal_to_article role check apply). Draft only.
CREATE OR REPLACE FUNCTION public.engine_create_draft(p_signal uuid, p_author uuid, p_language public.article_language,
  p_title text, p_dek text, p_body text, p_slug text, p_seo_title text, p_seo_description text)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE a uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.authors WHERE id = p_author AND active) THEN
    RAISE EXCEPTION 'author not found or inactive' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.articles(article_language, title, dek, body_html, slug, format, nature, state, author_id, seo_title, seo_description)
  VALUES (p_language, p_title, p_dek, p_body, p_slug, 'news', 'editorial', 'draft', p_author,
          nullif(left(p_seo_title,70),''), nullif(left(p_seo_description,170),''))
  RETURNING id INTO a;
  PERFORM public.convert_signal_to_article(p_signal, a, NULL);
  UPDATE public.watch_signals SET draft_generated_at = now() WHERE id = p_signal;
  RETURN a;
END $$;
REVOKE ALL ON FUNCTION public.engine_create_draft(uuid,uuid,public.article_language,text,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.engine_create_draft(uuid,uuid,public.article_language,text,text,text,text,text,text) TO authenticated;

-- 6. Scheduler token: generated inside the database, stored in Vault, verified by a private helper.
SELECT vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'), 'engine_cron_token', 'Bearer token for the hourly monitoring schedule')
WHERE NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'engine_cron_token');
CREATE OR REPLACE FUNCTION private.verify_engine_token(p_token text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(length(p_token) >= 32 AND EXISTS (
    SELECT 1 FROM vault.decrypted_secrets WHERE name = 'engine_cron_token' AND decrypted_secret = p_token), false) $$;
REVOKE ALL ON FUNCTION private.verify_engine_token(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.verify_engine_token(text) TO service_role;
CREATE FUNCTION public.engine_verify_token(p_token text) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$ SELECT private.verify_engine_token(p_token) $$;
REVOKE ALL ON FUNCTION public.engine_verify_token(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.engine_verify_token(text) TO service_role;

-- 7. Audit trail for engine tables
CREATE INDEX IF NOT EXISTS watch_signals_relevance_idx ON public.watch_signals(relevance_label, status);