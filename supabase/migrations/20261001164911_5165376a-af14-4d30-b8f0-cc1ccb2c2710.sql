CREATE TABLE public.editorial_import_batches (
  batch_id text PRIMARY KEY,
  name text NOT NULL,
  authorized_by uuid NOT NULL,
  payload_hash text NOT NULL,
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','completed','rolled_back')),
  log jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  rolled_back_at timestamptz
);
REVOKE ALL ON public.editorial_import_batches FROM anon, authenticated;
GRANT ALL ON public.editorial_import_batches TO service_role;
ALTER TABLE public.editorial_import_batches ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.import_editorial_batch(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
DECLARE
  v_batch text := btrim(coalesce(p->>'batch_id',''));
  v_auth uuid; v_hash text := md5(p::text);
  v_ex record; s jsonb; st jsonb; tr jsonb; v_srcmap jsonb := '{}'; v_sid uuid; v_key text;
  v_new_src jsonb := '[]'; v_reused_src jsonb := '[]'; v_stories jsonb := '[]'; v_exc jsonb := '[]';
  v_used_keys text[] := '{}'; v_langs text[]; v_ids jsonb; v_en uuid; v_aid uuid; v_rel int := 0; v_srel int;
  v_img record; v_x text; v_xid uuid; v_cnt jsonb := '{"en":0,"es":0,"pt":0}';
  v_marker text := '(\mTODO\M|\mTBD\M|lorem ipsum|\mpendiente\M|\[\.\.\.\]|\.\.\.\s*$|…\s*$)';
BEGIN
  IF v_batch = '' THEN RAISE EXCEPTION 'batch_id is required'; END IF;
  IF coalesce(p->>'publication_mode','') <> 'draft_only' THEN RAISE EXCEPTION 'publication_mode must be draft_only'; END IF;
  IF nullif(btrim(p->>'name'),'') IS NULL THEN RAISE EXCEPTION 'name is required'; END IF;
  v_auth := (p->>'authorized_by')::uuid;
  IF v_auth IS NULL OR NOT EXISTS (SELECT 1 FROM profiles WHERE id = v_auth) THEN RAISE EXCEPTION 'authorized_by must be an existing user'; END IF;
  IF jsonb_typeof(p->'stories') <> 'array' OR jsonb_array_length(p->'stories') = 0 THEN RAISE EXCEPTION 'stories must be a non-empty array'; END IF;

  SELECT * INTO v_ex FROM editorial_import_batches WHERE batch_id = v_batch;
  IF FOUND THEN
    RETURN jsonb_build_object('batch_id', v_batch, 'already_processed', true, 'status', v_ex.status,
      'same_payload', v_ex.payload_hash = v_hash, 'created', 0);
  END IF;
  INSERT INTO editorial_import_batches(batch_id,name,authorized_by,payload_hash) VALUES (v_batch, p->>'name', v_auth, v_hash);

  -- Source keys may belong to only one story.
  SELECT array_agg(k) INTO v_used_keys FROM (
    SELECT k FROM jsonb_array_elements(p->'stories') x,
      LATERAL (SELECT x->>'primary_source' k UNION ALL SELECT jsonb_array_elements_text(coalesce(x->'supporting_sources','[]'))) y
    GROUP BY k HAVING count(DISTINCT x->>'story_key') > 1) z;

  FOR st IN SELECT * FROM jsonb_array_elements(p->'stories') LOOP
    BEGIN
      v_key := btrim(coalesce(st->>'story_key',''));
      IF v_key = '' THEN RAISE EXCEPTION 'story_key is required'; END IF;
      IF EXISTS (SELECT 1 FROM editorial_import_batches b, jsonb_array_elements(coalesce(b.log->'stories','[]')) e WHERE e->>'story_key' = v_key AND b.status <> 'rolled_back')
        OR (SELECT count(*) FROM jsonb_array_elements(p->'stories') q WHERE q->>'story_key' = v_key) > 1
        THEN RAISE EXCEPTION 'story_key % already used', v_key; END IF;
      IF (st->>'primary_source') = ANY(coalesce(v_used_keys,'{}')) OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(st->'supporting_sources','[]')) k WHERE k = ANY(coalesce(v_used_keys,'{}')))
        THEN RAISE EXCEPTION 'a source of this story is also used by another story'; END IF;
      IF nullif(st->>'primary_source','') IS NULL THEN RAISE EXCEPTION 'exactly one primary_source is required'; END IF;
      IF (st->>'primary_source') IN (SELECT jsonb_array_elements_text(coalesce(st->'supporting_sources','[]'))) THEN RAISE EXCEPTION 'primary source cannot also be supporting'; END IF;
      IF NOT EXISTS (SELECT 1 FROM authors WHERE id = (st->>'author_id')::uuid) THEN RAISE EXCEPTION 'unknown author_id'; END IF;
      IF (st->>'format') IS NULL OR (st->>'nature') IS NULL THEN RAISE EXCEPTION 'format and nature are required'; END IF;
      PERFORM (st->>'format')::article_format, (st->>'nature')::article_nature, coalesce(st->>'editorial_risk','routine')::editorial_risk;
      IF st ? 'published_at' OR st ? 'scheduled_for' THEN RAISE EXCEPTION 'publication dates are not accepted (draft_only)'; END IF;
      -- image: existing media asset with credit and rights
      IF st->>'image_id' IS NOT NULL THEN
        SELECT * INTO v_img FROM media_assets WHERE id = (st->>'image_id')::uuid;
        IF NOT FOUND THEN RAISE EXCEPTION 'unknown image_id'; END IF;
        IF nullif(btrim(v_img.credit),'') IS NULL OR v_img.rights_basis IS NULL THEN RAISE EXCEPTION 'image lacks credit or license'; END IF;
      END IF;
      -- translations
      SELECT array_agg(t->>'language' ORDER BY t->>'language') INTO v_langs FROM jsonb_array_elements(coalesce(st->'translations','[]')) t;
      IF v_langs IS DISTINCT FROM ARRAY['en','es','pt'] THEN RAISE EXCEPTION 'translations must be exactly en, es, pt (got %)', v_langs; END IF;
      FOR tr IN SELECT * FROM jsonb_array_elements(st->'translations') LOOP
        IF nullif(btrim(tr->>'title'),'') IS NULL OR nullif(btrim(tr->>'body_html'),'') IS NULL OR nullif(btrim(tr->>'slug'),'') IS NULL
          THEN RAISE EXCEPTION '% title, slug and body_html are required', tr->>'language'; END IF;
        IF (tr->>'slug') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' THEN RAISE EXCEPTION '% invalid slug', tr->>'language'; END IF;
        IF EXISTS (SELECT 1 FROM articles WHERE article_language = (tr->>'language')::article_language AND slug = tr->>'slug')
          OR EXISTS (SELECT 1 FROM article_slug_history WHERE slug = tr->>'slug')
          THEN RAISE EXCEPTION 'slug % already exists in %', tr->>'slug', tr->>'language'; END IF;
        IF NOT is_safe_html(tr->>'body_html') OR (tr->>'dek' IS NOT NULL AND NOT is_safe_html(tr->>'dek')) THEN RAISE EXCEPTION '% contains unsafe HTML', tr->>'language'; END IF;
        IF concat_ws(' ', tr->>'title', tr->>'dek', tr->>'body_html', tr->>'seo_title', tr->>'seo_description') ~* v_marker
          THEN RAISE EXCEPTION '% contains a placeholder or truncated text', tr->>'language'; END IF;
      END LOOP;
      -- referenced ids must exist
      FOR v_x IN SELECT jsonb_array_elements_text(coalesce(st->'topics','[]')) LOOP
        IF NOT EXISTS (SELECT 1 FROM topics WHERE slug_en = v_x) THEN RAISE EXCEPTION 'unknown topic %', v_x; END IF; END LOOP;
      FOR v_x IN SELECT jsonb_array_elements_text(coalesce(st->'company_ids','[]')) LOOP
        IF NOT EXISTS (SELECT 1 FROM companies WHERE id = v_x::uuid) THEN RAISE EXCEPTION 'unknown company %', v_x; END IF; END LOOP;
      FOR v_x IN SELECT jsonb_array_elements_text(coalesce(st->'person_ids','[]')) LOOP
        IF NOT EXISTS (SELECT 1 FROM people WHERE id = v_x::uuid) THEN RAISE EXCEPTION 'unknown person %', v_x; END IF; END LOOP;
      FOR v_x IN SELECT jsonb_array_elements_text(coalesce(st->'country_isos','[]')) LOOP
        IF NOT EXISTS (SELECT 1 FROM countries WHERE iso_code = upper(v_x)) THEN RAISE EXCEPTION 'unknown country %', v_x; END IF; END LOOP;

      -- sources of this story: reuse by normalized URL or create (subject to all existing source rules)
      v_ids := '[]';
      FOR v_x IN SELECT st->>'primary_source' UNION ALL SELECT jsonb_array_elements_text(coalesce(st->'supporting_sources','[]')) LOOP
        SELECT x INTO s FROM jsonb_array_elements(coalesce(p->'sources','[]')) x WHERE x->>'key' = v_x;
        IF s IS NULL THEN RAISE EXCEPTION 'source key % not defined', v_x; END IF;
        IF normalize_url(s->>'url') IS NULL THEN RAISE EXCEPTION 'source % has an invalid URL', v_x; END IF;
        SELECT id INTO v_sid FROM sources WHERE normalize_url(url) = normalize_url(s->>'url') ORDER BY created_at LIMIT 1;
        IF v_sid IS NOT NULL THEN
          v_reused_src := v_reused_src || jsonb_build_object('story_key', v_key, 'id', v_sid);
        ELSE
          INSERT INTO sources(company_id,url,normalized_hostname,publication_name,source_title,source_type,tier,published_date,retrieved_date,source_language,verification_status,verified_by,verified_at,internal_notes,created_by)
          VALUES ((s->>'company_id')::uuid, s->>'url', normalize_hostname(s->>'url'), s->>'publication_name', nullif(s->>'source_title',''),
            (s->>'source_type')::source_type, (s->>'tier')::source_tier, (s->>'published_date')::date, coalesce((s->>'retrieved_date')::date, current_date),
            coalesce(s->>'source_language','en'),
            CASE WHEN (s->>'verified')::boolean THEN 'verified' ELSE 'unverified' END::source_verification_status,
            CASE WHEN (s->>'verified')::boolean THEN v_auth END, CASE WHEN (s->>'verified')::boolean THEN now() END,
            format('Editorial import batch %s', v_batch), v_auth)
          RETURNING id INTO v_sid;
          v_new_src := v_new_src || jsonb_build_object('story_key', v_key, 'id', v_sid);
        END IF;
        v_ids := v_ids || jsonb_build_object('id', v_sid, 'role', CASE WHEN v_x = st->>'primary_source' THEN 'primary' ELSE 'supporting' END);
        s := NULL; v_sid := NULL;
      END LOOP;

      -- articles: EN original first
      v_en := NULL; v_srel := 0;
      FOR tr IN SELECT * FROM jsonb_array_elements(st->'translations') ORDER BY (value->>'language') <> 'en' LOOP
        INSERT INTO articles(article_language,title,slug,dek,body_html,format,nature,state,author_id,featured_image_id,editorial_risk,risk_reason,seo_title,seo_description,created_by)
        VALUES ((tr->>'language')::article_language, tr->>'title', tr->>'slug', nullif(tr->>'dek',''), tr->>'body_html',
          (st->>'format')::article_format, (st->>'nature')::article_nature, 'draft', (st->>'author_id')::uuid, (st->>'image_id')::uuid,
          coalesce(st->>'editorial_risk','routine')::editorial_risk, nullif(st->>'risk_reason',''), nullif(tr->>'seo_title',''), nullif(tr->>'seo_description',''), v_auth)
        RETURNING id INTO v_aid;
        IF v_en IS NULL THEN v_en := v_aid; ELSE INSERT INTO translations(source_article_id,target_article_id,created_by) VALUES (v_en, v_aid, v_auth); v_srel := v_srel + 1; END IF;
        INSERT INTO article_sources(article_id,source_id,role,created_by) SELECT v_aid, (e->>'id')::uuid, (e->>'role')::source_role, v_auth FROM jsonb_array_elements(v_ids) e;
        UPDATE articles SET primary_source_id = (SELECT (e->>'id')::uuid FROM jsonb_array_elements(v_ids) e WHERE e->>'role' = 'primary') WHERE id = v_aid;
        INSERT INTO article_topics(article_id,topic_id,created_by) SELECT v_aid, id, v_auth FROM topics WHERE slug_en IN (SELECT jsonb_array_elements_text(coalesce(st->'topics','[]')));
        INSERT INTO article_companies(article_id,company_id,created_by) SELECT v_aid, x::uuid, v_auth FROM jsonb_array_elements_text(coalesce(st->'company_ids','[]')) x;
        INSERT INTO article_people(article_id,person_id,created_by) SELECT v_aid, x::uuid, v_auth FROM jsonb_array_elements_text(coalesce(st->'person_ids','[]')) x;
        INSERT INTO article_countries(article_id,country_id,created_by) SELECT v_aid, id, v_auth FROM countries WHERE iso_code IN (SELECT upper(jsonb_array_elements_text(coalesce(st->'country_isos','[]'))));
        INSERT INTO article_responses(article_id,company_id,person_id,response_status,source_id,internal_notes,created_by)
          SELECT v_aid, (r->>'company_id')::uuid, (r->>'person_id')::uuid, (r->>'status')::response_status, (r->>'source_id')::uuid, r->>'internal_notes', v_auth
          FROM jsonb_array_elements(coalesce(st->'responses','[]')) r;
        v_srel := v_srel + jsonb_array_length(v_ids) + jsonb_array_length(coalesce(st->'topics','[]')) + jsonb_array_length(coalesce(st->'company_ids','[]'))
          + jsonb_array_length(coalesce(st->'person_ids','[]')) + jsonb_array_length(coalesce(st->'country_isos','[]')) + jsonb_array_length(coalesce(st->'responses','[]'));
        v_cnt := jsonb_set(v_cnt, ARRAY[tr->>'language'], to_jsonb((v_cnt->>(tr->>'language'))::int + 1));
        v_stories := v_stories || jsonb_build_object('story_key', v_key, 'article_id', v_aid, 'language', tr->>'language', 'original', v_aid = v_en);
      END LOOP;
      v_rel := v_rel + v_srel;
    EXCEPTION WHEN OTHERS THEN
      v_exc := v_exc || jsonb_build_object('story_key', st->>'story_key', 'reason', SQLERRM);
      -- the whole group (articles, sources created for it) is rolled back by the subtransaction
      v_new_src := (SELECT coalesce(jsonb_agg(e),'[]') FROM jsonb_array_elements(v_new_src) e WHERE e->>'story_key' IS DISTINCT FROM st->>'story_key');
      v_reused_src := (SELECT coalesce(jsonb_agg(e),'[]') FROM jsonb_array_elements(v_reused_src) e WHERE e->>'story_key' IS DISTINCT FROM st->>'story_key');
      v_stories := (SELECT coalesce(jsonb_agg(e),'[]') FROM jsonb_array_elements(v_stories) e WHERE e->>'story_key' IS DISTINCT FROM st->>'story_key');
    END;
  END LOOP;

  v_cnt := jsonb_build_object(
    'en', (SELECT count(*) FROM jsonb_array_elements(v_stories) e WHERE e->>'language'='en'),
    'es', (SELECT count(*) FROM jsonb_array_elements(v_stories) e WHERE e->>'language'='es'),
    'pt', (SELECT count(*) FROM jsonb_array_elements(v_stories) e WHERE e->>'language'='pt'));
  UPDATE editorial_import_batches SET status = 'completed', log = jsonb_build_object(
    'stories', (SELECT coalesce(jsonb_agg(DISTINCT jsonb_build_object('story_key', e->>'story_key')),'[]') FROM jsonb_array_elements(v_stories) e),
    'articles', v_stories, 'new_sources', v_new_src, 'reused_sources', v_reused_src, 'images_reused',
    (SELECT coalesce(jsonb_agg(DISTINCT q->>'image_id'),'[]') FROM jsonb_array_elements(p->'stories') q WHERE q->>'image_id' IS NOT NULL AND q->>'story_key' IN (SELECT e->>'story_key' FROM jsonb_array_elements(v_stories) e)),
    'relations', v_rel, 'exceptions', v_exc, 'previous_values', '[]'::jsonb)
  WHERE batch_id = v_batch;

  RETURN jsonb_build_object('batch_id', v_batch, 'already_processed', false,
    'groups_received', jsonb_array_length(p->'stories'),
    'groups_created', (SELECT count(DISTINCT e->>'story_key') FROM jsonb_array_elements(v_stories) e),
    'groups_rejected', jsonb_array_length(v_exc), 'articles_by_language', v_cnt,
    'sources_new', jsonb_array_length(v_new_src), 'sources_reused', jsonb_array_length(v_reused_src),
    'relations_created', v_rel, 'exceptions', v_exc, 'state', 'draft',
    'rollback', format('select public.rollback_editorial_batch(%L);', v_batch));
END $fn$;

CREATE OR REPLACE FUNCTION public.rollback_editorial_batch(p_batch_id text)
RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
DECLARE v_b record; v_ids uuid[]; v_src uuid[]; v_del_src int := 0; v_kept_src int := 0; v_n int;
BEGIN
  SELECT * INTO v_b FROM editorial_import_batches WHERE batch_id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('batch_id', p_batch_id, 'status', 'not_found', 'deleted_articles', 0); END IF;
  IF v_b.status = 'rolled_back' THEN RETURN jsonb_build_object('batch_id', p_batch_id, 'status', 'already_rolled_back', 'deleted_articles', 0); END IF;
  SELECT array_agg((e->>'article_id')::uuid) INTO v_ids FROM jsonb_array_elements(coalesce(v_b.log->'articles','[]')) e;
  IF EXISTS (SELECT 1 FROM articles WHERE id = ANY(coalesce(v_ids,'{}')) AND (state <> 'draft' OR published_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'batch % has articles that are no longer drafts; rollback requires editorial confirmation', p_batch_id;
  END IF;
  DELETE FROM article_state_history WHERE article_id = ANY(coalesce(v_ids,'{}'));
  UPDATE articles SET primary_source_id = NULL WHERE id = ANY(coalesce(v_ids,'{}'));
  DELETE FROM translations WHERE target_article_id = ANY(coalesce(v_ids,'{}')) OR source_article_id = ANY(coalesce(v_ids,'{}'));
  DELETE FROM articles WHERE id = ANY(coalesce(v_ids,'{}'));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  SELECT array_agg((e->>'id')::uuid) INTO v_src FROM jsonb_array_elements(coalesce(v_b.log->'new_sources','[]')) e;
  WITH d AS (DELETE FROM sources s WHERE s.id = ANY(coalesce(v_src,'{}'))
      AND NOT EXISTS (SELECT 1 FROM article_sources a WHERE a.source_id = s.id)
      AND NOT EXISTS (SELECT 1 FROM articles a WHERE a.primary_source_id = s.id) RETURNING 1)
    SELECT count(*) INTO v_del_src FROM d;
  v_kept_src := coalesce(cardinality(v_src),0) - v_del_src;
  UPDATE editorial_import_batches SET status = 'rolled_back', rolled_back_at = now(),
    log = log || jsonb_build_object('rollback', jsonb_build_object('at', now(), 'deleted_articles', v_n, 'deleted_sources', v_del_src, 'kept_shared_sources', v_kept_src))
  WHERE batch_id = p_batch_id;
  RETURN jsonb_build_object('batch_id', p_batch_id, 'status', 'rolled_back', 'deleted_articles', v_n, 'deleted_sources', v_del_src, 'kept_shared_sources', v_kept_src);
END $fn$;

REVOKE ALL ON FUNCTION public.import_editorial_batch(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rollback_editorial_batch(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_editorial_batch(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.rollback_editorial_batch(text) TO service_role;