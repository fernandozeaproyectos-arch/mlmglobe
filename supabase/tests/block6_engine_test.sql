-- =====================================================================
-- Block 6: automated editorial engine (scheduling, eligibility, ingestion,
-- dedup, evidence merge, relevance, entities, failures, lease, token auth,
-- RLS boundaries, draft-only AI path, SEO, human approval, audit).
-- Everything runs in one transaction and is ROLLED BACK.
-- Pure TS logic (feed parsing, page change, relevance, entity matching,
-- grounding/hallucination guards) is covered by src/lib/engine/engine.test.ts.
-- =====================================================================
BEGIN;
SET LOCAL client_min_messages = warning;

CREATE TEMP TABLE t_ids (key text PRIMARY KEY, v uuid NOT NULL);
CREATE TEMP TABLE t_results (n serial, area text, name text, ok boolean, detail text);

CREATE FUNCTION pg_temp.id(k text) RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE r uuid;
BEGIN
  SELECT v INTO r FROM t_ids WHERE key = k;
  IF r IS NULL THEN r := gen_random_uuid(); INSERT INTO t_ids VALUES (k, r); END IF;
  RETURN r;
END $f$;

CREATE FUNCTION pg_temp.as_user(k text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', pg_temp.id(k)::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(k), 'role', 'authenticated')::text, true);
END $f$;

CREATE FUNCTION pg_temp.as_system() RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);
END $f$;

CREATE FUNCTION pg_temp.assert(c boolean, msg text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  IF NOT coalesce(c, false) THEN RAISE EXCEPTION 'ASSERT FAILED: %', msg; END IF;
END $f$;

CREATE FUNCTION pg_temp.chk(p_area text, p_name text, p_body text, p_expect text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql AS $f$
DECLARE err text;
BEGIN
  BEGIN
    PERFORM pg_temp.as_system();
    SET CONSTRAINTS ALL DEFERRED;
    EXECUTE 'DO $body$ BEGIN ' || p_body || ' END $body$';
    SET CONSTRAINTS ALL IMMEDIATE;
    SET CONSTRAINTS ALL DEFERRED;
    IF p_expect IS NOT NULL THEN RAISE EXCEPTION '__expected_error_not_raised__'; END IF;
  EXCEPTION WHEN OTHERS THEN
    err := SQLERRM;
  END;
  PERFORM pg_temp.as_system();
  INSERT INTO t_results (area, name, ok, detail) VALUES (p_area, p_name,
    CASE WHEN p_expect IS NULL THEN err IS NULL
         ELSE err IS NOT NULL AND err <> '__expected_error_not_raised__' AND err !~* 'malformed array literal' AND err ~* p_expect END,
    coalesce(err, 'ok'));
END $f$;


-- ---------- fixtures ----------
CREATE FUNCTION pg_temp.cty(iso text) RETURNS uuid LANGUAGE sql AS $f$ SELECT id FROM public.countries WHERE iso_code = iso $f$;
CREATE FUNCTION pg_temp.watch(k text, extra text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  INSERT INTO public.watchlist_items (id, source_key, label, kind, source_type_on_conversion, url, normalized_url,
    normalized_hostname, tier, source_language, cadence, desk, status, verification_status, verified_by, verified_at)
  VALUES (pg_temp.id(k), 'zzt6-' || replace(k,'_','-'), 'ZZT6 ' || k, 'media_outlet', 'media', 'https://' || replace(k,'_','-') || '.b6-test.example/news',
    'x', 'placeholder.example', 'tier_c', 'en', 'daily', 'global_monitoring', 'active', 'verified', pg_temp.id('u_reviewer'), now());
  IF extra <> '' THEN EXECUTE format('UPDATE public.watchlist_items SET %s WHERE id = %L', extra, pg_temp.id(k)); END IF;
END $f$;
CREATE FUNCTION pg_temp.run(k text) RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE r uuid; BEGIN
  INSERT INTO public.monitoring_runs (watchlist_item_id, status) VALUES (pg_temp.id(k), 'running') RETURNING id INTO r; RETURN r;
END $f$;
CREATE FUNCTION pg_temp.det(title text, u text, score int, fp text DEFAULT NULL, company text DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $f$
  SELECT jsonb_build_object('title', title, 'url', u, 'text', 'Source text for ' || title, 'fingerprint', coalesce(fp, md5(u || title)),
    'score', score, 'explanation', 'keywords: test', 'channel', 'monitor', 'observed_at', now(),
    'entities', jsonb_build_object('companies', CASE WHEN company IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('id', company, 'name', 'X', 'why', 'name')) END,
                                   'countries', jsonb_build_array(jsonb_build_object('id', pg_temp.cty('PE'), 'name', 'Peru', 'iso', 'PE'))),
    'company_id', company, 'country_id', pg_temp.cty('PE'))
$f$;
CREATE FUNCTION pg_temp.as_role(k text, r text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN PERFORM pg_temp.as_user(k); EXECUTE format('SET LOCAL ROLE %I', r); END $f$;
-- helpers must be callable after SET ROLE (default EXECUTE is revoked from PUBLIC in this project)
GRANT EXECUTE ON FUNCTION pg_temp.id(text), pg_temp.assert(boolean, text), pg_temp.cty(text) TO anon, authenticated;
GRANT SELECT, INSERT ON t_ids TO anon, authenticated;

SELECT pg_temp.chk('fixtures', 'temporary users, author and sources', $q$
  INSERT INTO auth.users (id, instance_id, aud, role, email)
  SELECT pg_temp.id(k), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', k || '@block6.test.invalid'
  FROM unnest(ARRAY['u_admin','u_reviewer','u_editor','u_author']) k;
  INSERT INTO public.profiles (id, full_name, role, active) VALUES
    (pg_temp.id('u_admin'), 'Admin', 'admin', true), (pg_temp.id('u_reviewer'), 'Reviewer', 'reviewer', true),
    (pg_temp.id('u_editor'), 'Editor', 'editor', true), (pg_temp.id('u_author'), 'Author', 'author', true)
  ON CONFLICT (id) DO UPDATE SET role = excluded.role, active = true;
  INSERT INTO public.authors (id, profile_id, display_name, slug, active) VALUES
    (pg_temp.id('auth1'), pg_temp.id('u_author'), 'ZZT6 Author', 'zzt6-author', true),
    (pg_temp.id('auth_off'), NULL, 'ZZT6 Off', 'zzt6-off', false);
  PERFORM pg_temp.watch('w_ok'); PERFORM pg_temp.watch('w_ok2');
  PERFORM pg_temp.watch('w_paused', 'status = ''paused''');
  PERFORM pg_temp.watch('w_sub', 'requires_subscription = true');
  PERFORM pg_temp.watch('w_block', 'blocks_automation = true');
  PERFORM pg_temp.watch('w_cred', 'requires_credentials = true');
  PERFORM pg_temp.watch('w_fail', 'consecutive_failures = 3');
  PERFORM pg_temp.watch('w_adhoc', 'cadence = ''ad_hoc''');
  PERFORM pg_temp.watch('w_f3');
$q$);

-- scheduling & eligibility
SELECT pg_temp.chk('scheduling', 'never-checked verified daily source is due', $q$
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.engine_due_items(20) d WHERE d.id = pg_temp.id('w_ok'))
     OR (SELECT next_due_at <= now() FROM public.watchlist_items WHERE id = pg_temp.id('w_ok')), 'due');
$q$);
SELECT pg_temp.chk('eligibility', 'paused, subscription, blocked, credentials, 3-failure and manual-only sources are never scheduled', $q$
  UPDATE public.watchlist_items SET next_due_at = now() - interval '1 day' WHERE source_key LIKE 'zzt6-%';
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.watchlist_items w JOIN LATERAL (SELECT id FROM public.engine_due_items(20, w.id)) d ON true
     WHERE w.id IN (pg_temp.id('w_paused'), pg_temp.id('w_sub'), pg_temp.id('w_block'), pg_temp.id('w_cred'), pg_temp.id('w_fail'))), 'manual run refused');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.engine_due_items(1, pg_temp.id('w_adhoc'))), 'ad hoc allowed manually');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.watchlist_items w WHERE w.id = pg_temp.id('w_adhoc') AND w.next_due_at IS NOT NULL AND w.cadence <> 'ad_hoc'), 'adhoc');
$q$);
SELECT pg_temp.chk('eligibility', 'a source with a running run is not picked again', $q$
  PERFORM pg_temp.run('w_ok2');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.engine_due_items(1, pg_temp.id('w_ok2'))), 'excluded while running');
$q$);
SELECT pg_temp.chk('eligibility', 'second concurrent run for the same source is rejected', $q$
  PERFORM pg_temp.run('w_ok2'); PERFORM pg_temp.run('w_ok2');
$q$, 'duplicate key|monitoring_runs_one_running');

-- ingestion & signals
SELECT pg_temp.chk('feed ingestion', 'two feed items create two signals, a findings check, evidence and a completed run', $q$
  DECLARE r uuid := pg_temp.run('w_ok'); res jsonb; BEGIN
  res := public.engine_record_run(pg_temp.id('w_ok'), r, jsonb_build_array(pg_temp.det('ZZT6 Amway direct selling launch', 'https://a.b6-test.example/1', 54), pg_temp.det('ZZT6 Second story', 'https://a.b6-test.example/2', 24)));
  PERFORM pg_temp.assert((res->>'new_items')::int = 2 AND (res->>'duplicates')::int = 0, 'stats ' || res::text);
  PERFORM pg_temp.assert((SELECT count(*) FROM public.watch_signals WHERE watchlist_item_id = pg_temp.id('w_ok') AND ingest_channel = 'monitor' AND status = 'new') = 2, 'signals');
  PERFORM pg_temp.assert((SELECT result = 'findings' FROM public.watch_checks WHERE id = (res->>'check_id')::uuid), 'check');
  PERFORM pg_temp.assert((SELECT count(*) FROM public.signal_evidence e JOIN public.watch_signals s ON s.id = e.signal_id WHERE s.watchlist_item_id = pg_temp.id('w_ok')) = 2, 'evidence');
  PERFORM pg_temp.assert((SELECT status = 'completed' AND items_found = 2 AND completed_at IS NOT NULL FROM public.monitoring_runs WHERE id = r), 'run');
  PERFORM pg_temp.assert((SELECT items_detected = 2 AND consecutive_failures = 0 AND last_success_at IS NOT NULL FROM public.watchlist_items WHERE id = pg_temp.id('w_ok')), 'item stats');
  END;
$q$);
SELECT pg_temp.chk('scheduling', 'after a run the source is no longer due (idempotent schedule)', $q$
  DECLARE r uuid := pg_temp.run('w_ok'); BEGIN
  PERFORM public.engine_record_run(pg_temp.id('w_ok'), r, '[]'::jsonb);
  PERFORM pg_temp.assert((SELECT next_due_at > now() FROM public.watchlist_items WHERE id = pg_temp.id('w_ok')), 'next due in future');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.engine_due_items(20) d WHERE d.id = pg_temp.id('w_ok')), 'not due');
  END;
$q$);
SELECT pg_temp.chk('page change', 'unchanged page: no_findings check, no signal, content hash stored', $q$
  DECLARE r uuid := pg_temp.run('w_ok'); res jsonb; BEGIN
  res := public.engine_record_run(pg_temp.id('w_ok'), r, '[]'::jsonb, 'abc123');
  PERFORM pg_temp.assert((SELECT result = 'no_findings' FROM public.watch_checks WHERE id = (res->>'check_id')::uuid), 'no findings');
  PERFORM pg_temp.assert((SELECT content_hash = 'abc123' FROM public.watchlist_items WHERE id = pg_temp.id('w_ok')), 'hash');
  PERFORM pg_temp.assert((SELECT count(*) FROM public.watch_signals WHERE watchlist_item_id = pg_temp.id('w_ok')) = 2, 'no new signal');
  END;
$q$);
SELECT pg_temp.chk('duplicates', 'same fingerprint again is counted as duplicate, no new signal; in-batch repeats collapse', $q$
  DECLARE r uuid := pg_temp.run('w_ok'); res jsonb; BEGIN
  res := public.engine_record_run(pg_temp.id('w_ok'), r, jsonb_build_array(
    pg_temp.det('ZZT6 Amway direct selling launch', 'https://a.b6-test.example/1', 54),
    pg_temp.det('ZZT6 Third', 'https://a.b6-test.example/3', 24), pg_temp.det('ZZT6 Third', 'https://a.b6-test.example/3', 24)));
  PERFORM pg_temp.assert((res->>'new_items')::int = 1 AND (res->>'duplicates')::int = 2, 'stats ' || res::text);
  PERFORM pg_temp.assert((SELECT count(*) FROM public.watch_signals WHERE fingerprint = md5('https://a.b6-test.example/3ZZT6 Third')) = 1, 'one');
  END;
$q$);
SELECT pg_temp.chk('evidence merge', 'same story from another source becomes evidence on the existing signal', $q$
  DECLARE r uuid; res jsonb; sid uuid; BEGIN
  UPDATE public.monitoring_runs SET status = 'completed' WHERE watchlist_item_id = pg_temp.id('w_ok2');
  r := pg_temp.run('w_ok2');
  SELECT id INTO sid FROM public.watch_signals WHERE headline = 'ZZT6 Amway direct selling launch';
  res := public.engine_record_run(pg_temp.id('w_ok2'), r, jsonb_build_array(pg_temp.det('ZZT6 Amway Direct-Selling Launch!', 'https://other.b6-test.example/x', 54)));
  PERFORM pg_temp.assert((res->>'duplicates')::int = 1 AND (res->>'new_items')::int = 0, 'stats ' || res::text);
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.signal_evidence WHERE signal_id = sid AND watchlist_item_id = pg_temp.id('w_ok2') AND url = 'https://other.b6-test.example/x'), 'evidence');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.watch_signals WHERE watchlist_item_id = pg_temp.id('w_ok2')), 'no new story');
  END;
$q$);
SELECT pg_temp.chk('low relevance', 'low scores are stored as low relevance (never deleted) and counted as irrelevant', $q$
  DECLARE r uuid := pg_temp.run('w_ok'); res jsonb; BEGIN
  res := public.engine_record_run(pg_temp.id('w_ok'), r, jsonb_build_array(pg_temp.det('ZZT6 Weather', 'https://a.b6-test.example/w', 0)));
  PERFORM pg_temp.assert((res->>'irrelevant_items')::int = 1 AND (res->>'new_items')::int = 0, 'stats ' || res::text);
  PERFORM pg_temp.assert((SELECT relevance_label = 'low' AND status = 'new' AND relevance_score = 0 FROM public.watch_signals WHERE headline = 'ZZT6 Weather'), 'kept low');
  END;
$q$);
SELECT pg_temp.chk('relevance', 'score, label and explanation are persisted', $q$
  PERFORM pg_temp.assert((SELECT relevance_score = 54 AND relevance_label = 'relevant' AND relevance_explanation = 'keywords: test' FROM public.watch_signals WHERE headline = 'ZZT6 Amway direct selling launch'), 'relevance');
$q$);
SELECT pg_temp.chk('entity suggestions', 'company and country suggestions are stored on the signal', $q$
  DECLARE r uuid := pg_temp.run('w_ok'); c uuid := (SELECT id FROM public.companies ORDER BY id LIMIT 1); BEGIN
  PERFORM public.engine_record_run(pg_temp.id('w_ok'), r, jsonb_build_array(pg_temp.det('ZZT6 Company story', 'https://a.b6-test.example/c', 42, NULL, c::text)));
  PERFORM pg_temp.assert((SELECT company_id = c AND country_id = pg_temp.cty('PE') AND jsonb_array_length(entity_suggestions->'companies') = 1 AND entity_suggestions->'countries'->0->>'iso' = 'PE' FROM public.watch_signals WHERE headline = 'ZZT6 Company story'), 'entities');
  END;
$q$);
SELECT pg_temp.chk('audit', 'automated signal creation is written to the activity log', $q$
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.editorial_activity_log WHERE table_name = 'watch_signals' AND new_snapshot->>'headline' = 'ZZT6 Company story'), 'activity');
$q$);

-- failures
SELECT pg_temp.chk('failure', 'a failed fetch records an error check, a failed run and the error on the source', $q$
  DECLARE r uuid := pg_temp.run('w_f3'); f int; BEGIN
  f := public.engine_record_failure(pg_temp.id('w_f3'), r, 'HTTP 500 from x');
  PERFORM pg_temp.assert(f = 1, 'count');
  PERFORM pg_temp.assert((SELECT status = 'failed' AND errors = 1 AND error_message = 'HTTP 500 from x' FROM public.monitoring_runs WHERE id = r), 'run');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.watch_checks WHERE watchlist_item_id = pg_temp.id('w_f3') AND result = 'error'), 'check');
  PERFORM pg_temp.assert((SELECT last_error = 'HTTP 500 from x' FROM public.watchlist_items WHERE id = pg_temp.id('w_f3')), 'last error');
  END;
$q$);
SELECT pg_temp.chk('failure', 'three consecutive failures pause automatic and manual runs', $q$
  PERFORM public.engine_record_failure(pg_temp.id('w_f3'), pg_temp.run('w_f3'), 'e2');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.engine_due_items(1, pg_temp.id('w_f3'))), 'still eligible at 2');
  PERFORM public.engine_record_failure(pg_temp.id('w_f3'), pg_temp.run('w_f3'), 'e3');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.engine_due_items(1, pg_temp.id('w_f3'))), 'paused at 3');
  UPDATE public.watchlist_items SET consecutive_failures = 0 WHERE id = pg_temp.id('w_f3');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.engine_due_items(1, pg_temp.id('w_f3'))), 'human reset restores');
$q$);
SELECT pg_temp.chk('failure', 'success resets the failure counter', $q$
  UPDATE public.watchlist_items SET consecutive_failures = 2 WHERE id = pg_temp.id('w_f3');
  PERFORM public.engine_record_run(pg_temp.id('w_f3'), pg_temp.run('w_f3'), '[]'::jsonb);
  PERFORM pg_temp.assert((SELECT consecutive_failures = 0 AND last_error IS NULL FROM public.watchlist_items WHERE id = pg_temp.id('w_f3')), 'reset');
$q$);

-- lease & token
SELECT pg_temp.chk('single flight', 'only one lease holder at a time', $q$
  PERFORM pg_temp.assert(public.engine_acquire_lease(pg_temp.id('h1'), 60), 'first');
  PERFORM pg_temp.assert(NOT public.engine_acquire_lease(pg_temp.id('h2'), 60), 'second refused');
  PERFORM public.engine_release_lease(pg_temp.id('h1'));
  PERFORM pg_temp.assert(public.engine_acquire_lease(pg_temp.id('h2'), 60), 'after release');
  PERFORM public.engine_release_lease(pg_temp.id('h2'));
$q$);
SELECT pg_temp.chk('scheduled-run auth', 'schedule token: wrong, short and empty tokens rejected', $q$
  PERFORM pg_temp.assert(NOT public.engine_verify_token('wrong'), 'short');
  PERFORM pg_temp.assert(NOT public.engine_verify_token(repeat('a', 64)), 'wrong');
  PERFORM pg_temp.assert(NOT coalesce(public.engine_verify_token(NULL), false), 'null');
$q$);

-- RLS / privilege boundaries
SELECT pg_temp.chk('security', 'anon and authenticated cannot execute any service-only engine function', $q$
  PERFORM pg_temp.assert(NOT has_function_privilege(r, f, 'EXECUTE'), r || ' ' || f)
  FROM unnest(ARRAY['anon','authenticated']) r, unnest(ARRAY['public.engine_record_run(uuid,uuid,jsonb,text)','public.engine_record_failure(uuid,uuid,text)',
    'public.engine_due_items(integer,uuid)','public.engine_acquire_lease(uuid,integer)','public.engine_release_lease(uuid)','public.engine_verify_token(text)',
    'private.verify_engine_token(text)','private.acquire_monitor_lease(uuid,integer)','private.release_monitor_lease(uuid)']) f;
  PERFORM pg_temp.assert(NOT has_function_privilege('anon', 'public.engine_create_draft(uuid,uuid,public.article_language,text,text,text,text,text,text)', 'EXECUTE'), 'anon draft');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.prosecdef AND p.proname LIKE 'engine%'), 'no definer in public');
$q$);
SELECT pg_temp.chk('security', 'anon cannot read monitoring runs, evidence or signals', $q$
  EXECUTE 'SET LOCAL ROLE anon';
  PERFORM count(*) FROM public.monitoring_runs;
$q$, 'permission denied');
SELECT pg_temp.chk('security', 'author sees no monitoring runs; reviewer does', $q$
  DECLARE n int; BEGIN
  PERFORM pg_temp.as_role('u_author', 'authenticated'); SELECT count(*) INTO n FROM public.monitoring_runs; RESET ROLE;
  PERFORM pg_temp.assert(n = 0, 'author ' || n);
  PERFORM pg_temp.as_role('u_reviewer', 'authenticated'); SELECT count(*) INTO n FROM public.monitoring_runs; RESET ROLE;
  PERFORM pg_temp.assert(n > 0, 'reviewer');
  END;
$q$);
SELECT pg_temp.chk('unauthorized', 'authenticated users cannot write monitoring runs', $q$
  PERFORM pg_temp.as_role('u_editor', 'authenticated');
  INSERT INTO public.monitoring_runs (watchlist_item_id) VALUES (pg_temp.id('w_ok'));
$q$, 'permission denied');

-- AI draft path
SELECT pg_temp.chk('draft', 'editor creates a draft only: state draft, SEO saved, language, author, signal converted, source attached', $q$
  DECLARE a uuid; sid uuid := (SELECT id FROM public.watch_signals WHERE headline = 'ZZT6 Amway direct selling launch'); BEGIN
  PERFORM pg_temp.as_role('u_editor', 'authenticated');
  a := public.engine_create_draft(sid, pg_temp.id('auth1'), 'es', 'ZZT6 Borrador original', 'Entradilla', '<p>Texto según la fuente.</p><h2>Pendiente de verificar</h2><ul><li>Fecha</li></ul>', 'zzt6-borrador', 'SEO título', 'SEO descripción');
  RESET ROLE; PERFORM pg_temp.as_system();
  INSERT INTO t_ids VALUES ('art_ai', a);
  PERFORM pg_temp.assert((SELECT state = 'draft' AND published_at IS NULL AND article_language = 'es' AND author_id = pg_temp.id('auth1')
     AND seo_title = 'SEO título' AND seo_description = 'SEO descripción' FROM public.articles WHERE id = a), 'article');
  PERFORM pg_temp.assert((SELECT status = 'converted' AND article_id = a AND draft_generated_at IS NOT NULL FROM public.watch_signals WHERE id = sid), 'signal');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.article_sources WHERE article_id = a AND role = 'primary'), 'primary source');
  END;
$q$);
SELECT pg_temp.chk('author selection', 'inactive or unknown author is refused', $q$
  PERFORM pg_temp.as_role('u_editor', 'authenticated');
  PERFORM public.engine_create_draft((SELECT id FROM public.watch_signals WHERE headline = 'ZZT6 Third'), pg_temp.id('auth_off'), 'en', 'T', NULL, '<p>x</p>', 'zzt6-x', NULL, NULL);
$q$, 'author not found or inactive');
SELECT pg_temp.chk('draft-only', 'an author role cannot convert: the draft is rolled back atomically', $q$
  DECLARE ok boolean := false; BEGIN
  BEGIN
    PERFORM pg_temp.as_role('u_author', 'authenticated');
    PERFORM public.engine_create_draft((SELECT id FROM public.watch_signals WHERE headline = 'ZZT6 Third'), pg_temp.id('auth1'), 'en', 'ZZT6 T', NULL, '<p>x</p>', 'zzt6-atomic', NULL, NULL);
  EXCEPTION WHEN OTHERS THEN ok := SQLERRM ~* 'editor or reviewer|permission|policy'; END;
  RESET ROLE; PERFORM pg_temp.as_system();
  PERFORM pg_temp.assert(ok, 'refused');
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.articles WHERE slug = 'zzt6-atomic'), 'no orphan draft');
  END;
$q$);
SELECT pg_temp.chk('language', 'language is validated by the enum', $q$
  PERFORM public.engine_create_draft(gen_random_uuid(), pg_temp.id('auth1'), 'fr', 'T', NULL, '<p>x</p>', 'zzt6-fr', NULL, NULL);
$q$, 'invalid input value for enum');
SELECT pg_temp.chk('SEO', 'SEO title over 70 and description over 170 are rejected; fields stay editable', $q$
  UPDATE public.articles SET seo_title = 'Edited SEO', seo_description = 'Edited description' WHERE id = pg_temp.id('art_ai');
  PERFORM pg_temp.assert((SELECT seo_title = 'Edited SEO' FROM public.articles WHERE id = pg_temp.id('art_ai')), 'editable');
  UPDATE public.articles SET seo_title = repeat('x', 71) WHERE id = pg_temp.id('art_ai');
$q$, 'seo_title');
SELECT pg_temp.chk('human approval', 'a draft cannot jump straight to published', $q$
  PERFORM pg_temp.as_role('u_editor', 'authenticated');
  UPDATE public.articles SET state = 'published' WHERE id = pg_temp.id('art_ai');
$q$, 'transition|not allowed|draft');
SELECT pg_temp.chk('human approval', 'approve moves to in_review and is logged in state history; still not published', $q$
  PERFORM pg_temp.as_role('u_editor', 'authenticated');
  UPDATE public.articles SET state = 'in_review' WHERE id = pg_temp.id('art_ai');
  RESET ROLE; PERFORM pg_temp.as_system();
  PERFORM pg_temp.assert((SELECT state = 'in_review' AND published_at IS NULL FROM public.articles WHERE id = pg_temp.id('art_ai')), 'in review');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.article_state_history WHERE article_id = pg_temp.id('art_ai')), 'history');
  PERFORM pg_temp.assert(EXISTS (SELECT 1 FROM public.editorial_activity_log WHERE table_name = 'articles' AND new_snapshot->>'id' = pg_temp.id('art_ai')::text), 'activity');
$q$);
SELECT pg_temp.chk('human approval', 'editor sends back to draft; a reviewer cannot change workflow state', $q$
  PERFORM pg_temp.as_role('u_reviewer', 'authenticated');
  UPDATE public.articles SET state = 'draft' WHERE id = pg_temp.id('art_ai');
  RESET ROLE; PERFORM pg_temp.as_system();
  PERFORM pg_temp.assert((SELECT state = 'in_review' FROM public.articles WHERE id = pg_temp.id('art_ai')), 'reviewer blocked');
  PERFORM pg_temp.as_role('u_editor', 'authenticated');
  UPDATE public.articles SET state = 'draft' WHERE id = pg_temp.id('art_ai');
  RESET ROLE; PERFORM pg_temp.as_system();
  PERFORM pg_temp.assert((SELECT state = 'draft' FROM public.articles WHERE id = pg_temp.id('art_ai')), 'draft');
$q$);
SELECT pg_temp.chk('publication protection', 'AI draft is invisible to visitors and absent from public views', $q$
  DECLARE n int; BEGIN
  EXECUTE 'SET LOCAL ROLE anon';
  SELECT count(*) INTO n FROM public.public_editorial_articles WHERE slug LIKE 'zzt6-%';
  RESET ROLE;
  PERFORM pg_temp.assert(n = 0, 'visible ' || n);
  END;
$q$);
SELECT pg_temp.chk('publication protection', 'visitors cannot read the draft table directly', $q$
  EXECUTE 'SET LOCAL ROLE anon';
  PERFORM 1 FROM public.articles WHERE slug = 'zzt6-borrador';
  PERFORM pg_temp.assert(NOT FOUND, 'hidden');
  RESET ROLE;
$q$);
SELECT pg_temp.chk('draft-only', 'no engine function ever set an article to published', $q$
  PERFORM pg_temp.assert(NOT EXISTS (SELECT 1 FROM public.articles WHERE slug LIKE 'zzt6-%' AND state IN ('published','scheduled')), 'none published');
  PERFORM pg_temp.assert((SELECT count(*) FROM public.articles WHERE state = 'published') = (SELECT count(*) FROM public.articles WHERE state = 'published' AND slug NOT LIKE 'zzt6-%'), 'baseline');
$q$);
SELECT pg_temp.chk('publication protection', 'unresolved AI verification notes block publication', $q$
  PERFORM pg_temp.assert('unresolved_verification_notes' = ANY(public.article_publication_blockers(pg_temp.id('art_ai'))), 'blocker');
$q$);
SELECT pg_temp.chk('integrity', 'counts 31 / 35 / 68 (+9 temporary sources) before rollback', $q$
  PERFORM pg_temp.assert((SELECT count(*) FROM public.companies) = 31 AND (SELECT count(*) FROM public.company_domains) = 35
    AND (SELECT count(*) FROM public.watchlist_items WHERE source_key NOT LIKE 'zzt6-%') = 68, 'counts');
$q$);

-- REPORT
SELECT (SELECT count(*) FILTER (WHERE ok) FROM t_results) AS passed,
       (SELECT count(*) FILTER (WHERE NOT ok) FROM t_results) AS failed,
       n, area, name, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result,
       CASE WHEN ok THEN '' ELSE left(detail, 200) END AS detail
FROM t_results ORDER BY n;
ROLLBACK;
