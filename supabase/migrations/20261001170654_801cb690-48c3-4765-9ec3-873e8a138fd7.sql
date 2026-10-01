-- Fingerprint of an imported draft: content, state, dates and every relation count.
CREATE OR REPLACE FUNCTION public.editorial_import_article_fp(p_id uuid)
RETURNS text LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT md5(concat_ws('|', a.updated_at, a.state, a.title, a.slug, a.dek, a.body_html, a.seo_title, a.seo_description, a.primary_source_id, a.featured_image_id,
    a.published_at, a.scheduled_for, a.editorial_risk,
    (SELECT count(*) FROM article_sources WHERE article_id = a.id), (SELECT count(*) FROM article_topics WHERE article_id = a.id),
    (SELECT count(*) FROM article_companies WHERE article_id = a.id), (SELECT count(*) FROM article_people WHERE article_id = a.id),
    (SELECT count(*) FROM article_countries WHERE article_id = a.id), (SELECT count(*) FROM article_responses WHERE article_id = a.id),
    (SELECT count(*) FROM translations WHERE source_article_id = a.id OR target_article_id = a.id),
    (SELECT count(*) FROM article_verifications WHERE article_id = a.id), (SELECT count(*) FROM article_revisions WHERE article_id = a.id),
    (SELECT count(*) FROM article_corrections WHERE article_id = a.id), (SELECT count(*) FROM article_slug_history WHERE article_id = a.id),
    (SELECT count(*) FROM article_state_history WHERE article_id = a.id)))
  FROM articles a WHERE a.id = p_id
$$;
REVOKE ALL ON FUNCTION public.editorial_import_article_fp(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.editorial_import_article_fp(uuid) TO service_role;

-- Importer: store the fingerprint of each created draft in the private log.
DO $do$ DECLARE d text; BEGIN
  d := pg_get_functiondef('public.import_editorial_batch(jsonb)'::regprocedure);
  d := replace(d, $r$'articles', v_stories, 'new_sources'$r$,
    $r$'articles', (SELECT coalesce(jsonb_agg(e || jsonb_build_object('status','created','fp', editorial_import_article_fp((e->>'article_id')::uuid))),'[]') FROM jsonb_array_elements(v_stories) e), 'new_sources'$r$);
  IF position('editorial_import_article_fp' in d) = 0 THEN RAISE EXCEPTION 'importer patch not applied'; END IF;
  EXECUTE d;
END $do$;
REVOKE ALL ON FUNCTION public.import_editorial_batch(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_editorial_batch(jsonb) TO service_role;

-- History stays append-only. Only exception: a delete of a single automatic creation entry (NULL -> draft)
-- during rollback_editorial_batch, for an article that the batch being rolled back logged as created.
CREATE OR REPLACE FUNCTION public.tg_state_history_append_only()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE v_batch text := nullif(current_setting('mlmg.rollback_batch', true), '');
BEGIN
  IF TG_OP = 'DELETE' AND v_batch IS NOT NULL AND OLD.from_state IS NULL AND OLD.to_state = 'draft'
     AND EXISTS (SELECT 1 FROM editorial_import_batches b, jsonb_array_elements(b.log->'articles') e
                 WHERE b.batch_id = v_batch AND b.status = 'completed' AND e->>'status' = 'created' AND (e->>'article_id')::uuid = OLD.article_id)
     AND EXISTS (SELECT 1 FROM articles a WHERE a.id = OLD.article_id AND a.state = 'draft' AND a.published_at IS NULL AND a.scheduled_for IS NULL)
  THEN RETURN OLD; END IF;
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '42501';
END $$;
REVOKE ALL ON FUNCTION public.tg_state_history_append_only() FROM PUBLIC, anon, authenticated;
DROP TRIGGER article_state_history_append_only ON public.article_state_history;
CREATE TRIGGER article_state_history_append_only BEFORE UPDATE OR DELETE ON public.article_state_history
  FOR EACH ROW EXECUTE FUNCTION public.tg_state_history_append_only();

CREATE OR REPLACE FUNCTION public.rollback_editorial_batch(p_batch_id text)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
DECLARE v_b record; e jsonb; v_ok uuid[] := '{}'; v_kept jsonb := '[]'; v_src uuid[]; v_del_src int := 0; v_n int := 0; v_reason text;
BEGIN
  SELECT * INTO v_b FROM editorial_import_batches WHERE batch_id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('batch_id', p_batch_id, 'status', 'not_found', 'deleted_articles', 0); END IF;
  IF v_b.status = 'rolled_back' THEN RETURN jsonb_build_object('batch_id', p_batch_id, 'status', 'already_rolled_back', 'deleted_articles', 0); END IF;

  -- Each created draft must be untouched since the import; otherwise it is kept and reported.
  FOR e IN SELECT * FROM jsonb_array_elements(coalesce(v_b.log->'articles','[]')) LOOP
    v_reason := NULL;
    IF e->>'status' IS DISTINCT FROM 'created' THEN v_reason := 'not logged as created';
    ELSIF NOT EXISTS (SELECT 1 FROM articles WHERE id = (e->>'article_id')::uuid) THEN v_reason := 'no longer exists';
    ELSIF EXISTS (SELECT 1 FROM articles WHERE id = (e->>'article_id')::uuid AND (state <> 'draft' OR published_at IS NOT NULL OR scheduled_for IS NOT NULL)) THEN v_reason := 'not a draft';
    ELSIF EXISTS (SELECT 1 FROM article_state_history WHERE article_id = (e->>'article_id')::uuid AND NOT (from_state IS NULL AND to_state = 'draft'))
       OR (SELECT count(*) FROM article_state_history WHERE article_id = (e->>'article_id')::uuid) > 1 THEN v_reason := 'history beyond automatic creation';
    ELSIF editorial_import_article_fp((e->>'article_id')::uuid) IS DISTINCT FROM e->>'fp' THEN v_reason := 'modified after import';
    END IF;
    IF v_reason IS NULL THEN v_ok := v_ok || (e->>'article_id')::uuid;
    ELSE v_kept := v_kept || jsonb_build_object('article_id', e->>'article_id', 'language', e->>'language', 'reason', v_reason); END IF;
  END LOOP;
  -- A translation group is deleted together or not at all.
  IF jsonb_array_length(v_kept) > 0 THEN
    UPDATE editorial_import_batches SET log = log || jsonb_build_object('rollback_refused', jsonb_build_object('at', now(), 'kept', v_kept)) WHERE batch_id = p_batch_id;
    RETURN jsonb_build_object('batch_id', p_batch_id, 'status', 'refused', 'deleted_articles', 0, 'kept', v_kept);
  END IF;

  PERFORM set_config('mlmg.rollback_batch', p_batch_id, true);
  -- 1. relations created by the batch
  DELETE FROM article_sources WHERE article_id = ANY(v_ok);
  UPDATE articles SET primary_source_id = NULL WHERE id = ANY(v_ok);
  DELETE FROM article_topics WHERE article_id = ANY(v_ok);
  DELETE FROM article_companies WHERE article_id = ANY(v_ok);
  DELETE FROM article_people WHERE article_id = ANY(v_ok);
  DELETE FROM article_countries WHERE article_id = ANY(v_ok);
  DELETE FROM article_responses WHERE article_id = ANY(v_ok);
  DELETE FROM translations WHERE target_article_id = ANY(v_ok) OR source_article_id = ANY(v_ok);
  -- 2. allowed automatic history
  DELETE FROM article_state_history WHERE article_id = ANY(v_ok);
  -- 3. drafts
  DELETE FROM articles WHERE id = ANY(v_ok);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM set_config('mlmg.rollback_batch', '', true);
  -- 4. new sources not used anywhere else
  SELECT array_agg((x->>'id')::uuid) INTO v_src FROM jsonb_array_elements(coalesce(v_b.log->'new_sources','[]')) x;
  WITH d AS (DELETE FROM sources s WHERE s.id = ANY(coalesce(v_src,'{}'))
      AND NOT EXISTS (SELECT 1 FROM article_sources a WHERE a.source_id = s.id)
      AND NOT EXISTS (SELECT 1 FROM articles a WHERE a.primary_source_id = s.id) RETURNING 1)
    SELECT count(*) INTO v_del_src FROM d;
  UPDATE editorial_import_batches SET status = 'rolled_back', rolled_back_at = now(),
    log = log || jsonb_build_object('rollback', jsonb_build_object('at', now(), 'deleted_articles', v_n, 'deleted_sources', v_del_src,
      'kept_shared_sources', coalesce(cardinality(v_src),0) - v_del_src))
  WHERE batch_id = p_batch_id;
  RETURN jsonb_build_object('batch_id', p_batch_id, 'status', 'rolled_back', 'deleted_articles', v_n, 'deleted_sources', v_del_src,
    'kept_shared_sources', coalesce(cardinality(v_src),0) - v_del_src);
END $fn$;
REVOKE ALL ON FUNCTION public.rollback_editorial_batch(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rollback_editorial_batch(text) TO service_role;