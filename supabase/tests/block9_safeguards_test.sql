-- Block 9: final editorial safeguards (migration 0023). One DO block that ALWAYS raises at the end, so every
-- temporary user, article, response, image, verification, slug and event is undone. No AI, no email, no publication
-- of real content. Output: "RESULT <passed>/<total>; failures: ...".
DO $$
DECLARE
  ftc uuid := '99a9cbe3-069d-468f-950f-60a694617474'; amway uuid := '60c5a633-fc64-4019-9dfe-a33416b3f533';
  ed uuid := gen_random_uuid(); rv uuid := gen_random_uuid(); au uuid := gen_random_uuid(); ad uuid := gen_random_uuid();
  art uuid := gen_random_uuid(); pub uuid := gen_random_uuid(); rev uuid := gen_random_uuid();
  m_own uuid := gen_random_uuid(); m_lic uuid := gen_random_uuid(); m_off uuid := gen_random_uuid();
  m_nc uuid := gen_random_uuid(); m_noalt uuid := gen_random_uuid(); m_nosrc uuid := gen_random_uuid();
  author uuid; ftc_slug text; pass int := 0; total int := 0; fail text := ''; b text[]; n int; t text;
BEGIN
  SELECT id INTO author FROM public.authors WHERE slug = 'mlm-globe-editorial';
  SELECT slug INTO ftc_slug FROM public.articles WHERE id = ftc;
  INSERT INTO auth.users (id, instance_id, aud, role, email) VALUES
    (ed, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'editor@block9.test.invalid'),
    (rv, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'reviewer@block9.test.invalid'),
    (au, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'author@block9.test.invalid'),
    (ad, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@block9.test.invalid');
  INSERT INTO public.profiles (id, full_name, role, active) VALUES
    (ed, 'TEST Editor', 'editor', true), (rv, 'TEST Reviewer', 'reviewer', true), (au, 'TEST Author', 'author', true), (ad, 'TEST Admin', 'admin', true);
  INSERT INTO public.articles (id, article_language, title, slug, body_html, format, nature, author_id, editorial_risk)
    VALUES (art, 'en', 'TEST block9 enhanced story', 'test-block9-article', '<p>TEST body text.</p>', 'news', 'editorial', author, 'enhanced');
  INSERT INTO public.article_companies (article_id, company_id, response_required) VALUES (art, amway, true);

  ---------------------------------------------------------------- RESPONSE (as editor)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ed, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  total := total + 12;
  BEGIN INSERT INTO public.article_responses (article_id, company_id, response_status) VALUES (art, amway, 'no_response'); fail := fail || ' notreq_to_noresp';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  BEGIN INSERT INTO public.article_responses (article_id, company_id, response_status) VALUES (art, amway, 'declined'); fail := fail || ' notreq_to_declined';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  BEGIN INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at, contact_method, contact_name, contact_address)
    VALUES (art, amway, 'requested', now(), 'email', 'TEST press office', 'press@test.invalid'); pass := pass + 1;
  EXCEPTION WHEN OTHERS THEN fail := fail || ' request:' || SQLERRM; END;
  BEGIN UPDATE public.article_responses SET response_status = 'no_response' WHERE article_id = art; fail := fail || ' noresp_before_48h';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  BEGIN UPDATE public.article_responses SET response_status = 'declined' WHERE article_id = art; pass := pass + 1; RAISE EXCEPTION 'undo';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'undo' THEN fail := fail || ' declined:' || SQLERRM; END IF; END;
  BEGIN UPDATE public.article_responses SET response_status = 'received' WHERE article_id = art; fail := fail || ' received_without_text';
  EXCEPTION WHEN check_violation THEN pass := pass + 1; END;
  BEGIN UPDATE public.article_responses SET response_status = 'received', response_text = 'TEST reply' WHERE article_id = art; pass := pass + 1; RAISE EXCEPTION 'undo';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'undo' THEN fail := fail || ' received:' || SQLERRM; END IF; END;
  BEGIN UPDATE public.article_responses SET response_status = 'no_response', wait_override_reason = 'short' WHERE article_id = art; fail := fail || ' override_short_reason';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  -- reviewer cannot override
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', rv, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN UPDATE public.article_responses SET response_status = 'no_response', wait_override_reason = 'TEST breaking public-interest story' WHERE article_id = art; fail := fail || ' reviewer_override';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', au, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN UPDATE public.article_responses SET response_status = 'no_response', wait_override_reason = 'TEST breaking public-interest story' WHERE article_id = art;
    GET DIAGNOSTICS n = ROW_COUNT; IF n = 0 THEN pass := pass + 1; ELSE fail := fail || ' author_override'; END IF;
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  -- editor override with reason
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ed, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN UPDATE public.article_responses SET response_status = 'no_response', wait_override_reason = 'TEST breaking public-interest story' WHERE article_id = art; pass := pass + 1;
  EXCEPTION WHEN OTHERS THEN fail := fail || ' editor_override:' || SQLERRM; END;
  SELECT count(*) INTO n FROM public.article_responses WHERE article_id = art AND wait_override_by = ed AND wait_override_at IS NOT NULL AND response_status = 'no_response';
  IF n = 1 THEN pass := pass + 1; ELSE fail := fail || ' override_recorded'; END IF;
  -- after 48 hours no override is needed
  DELETE FROM public.article_responses WHERE article_id = art;
  total := total + 1;
  BEGIN
    INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at, contact_method) VALUES (art, amway, 'requested', now() - interval '49 hours', 'contact_form');
    UPDATE public.article_responses SET response_status = 'no_response' WHERE article_id = art; pass := pass + 1;
  EXCEPTION WHEN OTHERS THEN fail := fail || ' noresp_after_48h:' || SQLERRM; END;

  ---------------------------------------------------------------- IMAGE (privileged runner, admin claims for settings)
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated')::text, true);
  INSERT INTO public.media_assets (id, storage_path, rights_basis, rights_status, image_source, credit, alt_en, alt_es, mime_type) VALUES
    (m_own, 'block9/own.jpg', 'TEST own photo', 'owned', 'TEST own shoot', NULL, 'TEST alt', 'TEST alt', 'image/jpeg'),
    (m_lic, 'block9/lic.jpg', 'TEST license', 'licensed', 'TEST agency', 'TEST photographer', 'TEST alt', 'TEST alt', 'image/jpeg'),
    (m_off, 'block9/off.jpg', 'TEST press kit', 'official_press_confirmed', 'TEST newsroom', 'TEST company', 'TEST alt', 'TEST alt', 'image/jpeg'),
    (m_nc, 'block9/nc.jpg', 'TEST external', 'rights_not_confirmed', 'TEST web', 'TEST', 'TEST alt', 'TEST alt', 'image/jpeg'),
    (m_noalt, 'block9/noalt.jpg', 'TEST own', 'owned', 'TEST own shoot', NULL, NULL, NULL, 'image/jpeg'),
    (m_nosrc, 'block9/nosrc.jpg', 'TEST own', 'owned', NULL, NULL, 'TEST alt', 'TEST alt', 'image/jpeg');
  total := total + 8;
  IF cardinality(public.media_publication_problems(m_own, 'en')) = 0 THEN pass := pass + 1; ELSE fail := fail || ' owned'; END IF;
  IF cardinality(public.media_publication_problems(m_lic, 'en')) = 0 THEN pass := pass + 1; ELSE fail := fail || ' licensed'; END IF;
  IF cardinality(public.media_publication_problems(m_off, 'en')) = 0 THEN pass := pass + 1; ELSE fail := fail || ' official'; END IF;
  UPDATE public.articles SET featured_image_id = m_nc WHERE id = art;
  IF 'featured_image_rights_not_confirmed' = ANY(public.article_publication_blockers(art)) THEN pass := pass + 1; ELSE fail := fail || ' nc_gate'; END IF;
  UPDATE public.articles SET featured_image_id = m_noalt WHERE id = art;
  IF 'featured_image_alt_missing' = ANY(public.article_publication_blockers(art)) THEN pass := pass + 1; ELSE fail := fail || ' alt_gate'; END IF;
  UPDATE public.articles SET featured_image_id = m_nosrc WHERE id = art;
  IF 'featured_image_source_missing' = ANY(public.article_publication_blockers(art)) THEN pass := pass + 1; ELSE fail := fail || ' src_gate'; END IF;
  UPDATE public.articles SET featured_image_id = NULL WHERE id = art;
  INSERT INTO public.editorial_settings (default_article_image_id, fallback_alt_en, fallback_alt_es) VALUES (m_nc, 'TEST fallback alt', 'TEST fallback alt');
  IF NOT public.article_fallback_image_resolves(art) AND 'no_fallback_image' = ANY(public.article_publication_blockers(art)) THEN pass := pass + 1; ELSE fail := fail || ' fallback_bypass'; END IF;
  UPDATE public.editorial_settings SET default_article_image_id = m_own;
  IF public.article_fallback_image_resolves(art) THEN pass := pass + 1; ELSE fail := fail || ' fallback_owned'; END IF;

  ---------------------------------------------------------------- VERIFICATION
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ed, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.articles SET state = 'pending_verification' WHERE id = art;
  total := total + 10;
  b := public.article_publication_blockers(art);
  IF 'verification_not_completed' = ANY(b) AND NOT ('enhanced_requires_pending_verification' = ANY(b)) THEN pass := pass + 1; ELSE fail := fail || ' stage_not_signoff'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', rv, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.complete_article_verification(art, 'TEST reviewer sign-off attempt'); fail := fail || ' reviewer_signoff';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', au, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.complete_article_verification(art, 'TEST author sign-off attempt'); fail := fail || ' author_signoff';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  RESET ROLE;
  SET LOCAL ROLE anon;
  BEGIN PERFORM public.complete_article_verification(art, 'TEST anonymous sign-off attempt'); fail := fail || ' anon_signoff';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ed, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.complete_article_verification(art, 'TEST facts checked against sources'); pass := pass + 1;
  EXCEPTION WHEN OTHERS THEN fail := fail || ' editor_signoff:' || SQLERRM; END;
  b := public.article_publication_blockers(art);
  IF public.article_verification_state(art) = 'completed' AND NOT ('verification_not_completed' = ANY(b)) THEN pass := pass + 1; ELSE fail := fail || ' signoff_clears'; END IF;
  UPDATE public.articles SET body_html = '<p>TEST body text, materially changed.</p>' WHERE id = art;
  b := public.article_publication_blockers(art);
  IF public.article_verification_state(art) = 'invalidated' AND 'verification_invalidated' = ANY(b) THEN pass := pass + 1; ELSE fail := fail || ' material_change'; END IF;
  PERFORM public.complete_article_verification(art, 'TEST re-verified after the change');
  BEGIN PERFORM public.fail_article_verification(art, 'TEST figure could not be confirmed'); pass := pass + 1;
  EXCEPTION WHEN OTHERS THEN fail := fail || ' fail_verif:' || SQLERRM; END;
  IF public.article_verification_state(art) = 'failed' AND (SELECT state FROM public.articles WHERE id = art) = 'draft' THEN pass := pass + 1; ELSE fail := fail || ' failure_invalidates'; END IF;
  UPDATE public.articles SET state = 'in_review' WHERE id = art;
  BEGIN UPDATE public.articles SET state = 'published' WHERE id = art; fail := fail || ' PUBLISHED';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%verification_not_completed%' THEN pass := pass + 1; ELSE fail := fail || ' pub_err:' || left(SQLERRM, 80); END IF; END;

  ---------------------------------------------------------------- URL
  total := total + 7;
  BEGIN UPDATE public.articles SET slug = 'test-block9-renamed' WHERE id = art; pass := pass + 1;
  EXCEPTION WHEN OTHERS THEN fail := fail || ' prepub_slug:' || SQLERRM; END;
  BEGIN UPDATE public.articles SET slug = ftc_slug WHERE id = art; fail := fail || ' dup_slug';
  EXCEPTION WHEN unique_violation THEN pass := pass + 1; END;
  RESET ROLE;
  SELECT count(*) INTO n FROM public.article_slug_history WHERE article_id = art;
  IF n = 0 THEN pass := pass + 1; ELSE fail := fail || ' prepub_history'; END IF;
  -- published fixture (triggers bypassed for fixture setup only; everything is rolled back)
  SET LOCAL session_replication_role = replica;
  INSERT INTO public.articles (id, article_language, title, slug, body_html, format, nature, author_id, state, published_at)
    VALUES (pub, 'en', 'TEST block9 published', 'test-block9-old', '<p>TEST</p>', 'news', 'editorial', author, 'published', now());
  SET LOCAL session_replication_role = origin;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ed, 'role', 'authenticated')::text, true);
  UPDATE public.articles SET slug = 'test-block9-new' WHERE id = pub;
  SELECT count(*) INTO n FROM public.article_slug_history WHERE article_id = pub AND slug = 'test-block9-old';
  IF n = 1 THEN pass := pass + 1; ELSE fail := fail || ' history'; END IF;
  SET LOCAL ROLE anon;
  SELECT current_slug INTO t FROM public.public_article_redirects WHERE article_language = 'en' AND old_slug = 'test-block9-old';
  IF t = 'test-block9-new' THEN pass := pass + 1; ELSE fail := fail || ' redirect(' || coalesce(t, 'null') || ')'; END IF;
  RESET ROLE;
  UPDATE public.articles SET slug = 'test-block9-old' WHERE id = pub;   -- back to the old address
  SELECT count(*) INTO n FROM public.public_article_redirects r WHERE r.old_slug = r.current_slug;
  IF n = 0 AND (SELECT slug FROM public.articles WHERE id = pub) = 'test-block9-old'
     AND EXISTS (SELECT 1 FROM public.article_slug_history WHERE article_id = pub AND slug = 'test-block9-new') THEN pass := pass + 1; ELSE fail := fail || ' loop'; END IF;
  BEGIN UPDATE public.articles SET slug = 'test-block9-new' WHERE id = art; fail := fail || ' history_claimed';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;

  ---------------------------------------------------------------- AUDIT
  total := total + 9;
  SELECT count(*) INTO n FROM public.editorial_events WHERE article_id = art AND event_type = 'RESPONSE_REQUESTED' AND actor_id = ed; IF n >= 1 THEN pass := pass + 1; ELSE fail := fail || ' ev_req'; END IF;
  SELECT count(*) INTO n FROM public.editorial_events WHERE article_id = art AND event_type = 'RESPONSE_STATUS_CHANGED'; IF n >= 1 THEN pass := pass + 1; ELSE fail := fail || ' ev_status'; END IF;
  SELECT count(*) INTO n FROM public.editorial_events WHERE article_id = art AND event_type = 'RESPONSE_WAIT_OVERRIDE' AND actor_id = ed AND details ? 'reason'; IF n = 1 THEN pass := pass + 1; ELSE fail := fail || ' ev_override'; END IF;
  SELECT count(*) INTO n FROM public.editorial_events WHERE article_id = art AND event_type IN ('VERIFICATION_COMPLETED','VERIFICATION_FAILED','VERIFICATION_INVALIDATED'); IF n = 4 THEN pass := pass + 1; ELSE fail := fail || ' ev_verif(' || n || ')'; END IF;
  SELECT count(*) INTO n FROM public.editorial_events WHERE article_id = pub AND event_type = 'ARTICLE_SLUG_CHANGED'; IF n = 2 THEN pass := pass + 1; ELSE fail := fail || ' ev_slug'; END IF;
  -- evidence retrieval event: written by the server (service role) only
  SET LOCAL ROLE service_role;
  BEGIN INSERT INTO public.editorial_events (event_type, actor_id, signal_id, details) VALUES ('EVIDENCE_RETRIEVAL', ed, 'ccc6c741-fa4a-45f6-b5a8-de0ccd2d012d', '{"outcome":"completed","new_evidence_stored":false}'); pass := pass + 1;
  EXCEPTION WHEN OTHERS THEN fail := fail || ' ev_evidence:' || SQLERRM; END;
  RESET ROLE;
  SET LOCAL ROLE authenticated;
  BEGIN INSERT INTO public.editorial_events (event_type, details) VALUES ('FAKE_EVENT', '{}'); fail := fail || ' client_event_insert';
  EXCEPTION WHEN insufficient_privilege THEN pass := pass + 1; END;
  RESET ROLE;
  -- regeneration event (dedicated type), editor only
  INSERT INTO public.article_revisions (id, article_id, title, body_html, slug, reason, created_by) VALUES (rev, art, 'TEST', '<p>TEST</p>', 'test-block9-renamed', 'TEST before regeneration', ed);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.record_article_regeneration(art, rev, '{"evidence_used":["TEST"]}'); pass := pass + 1;
  EXCEPTION WHEN OTHERS THEN fail := fail || ' ev_regen:' || SQLERRM; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', rv, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.record_article_regeneration(art, rev, '{}'); fail := fail || ' reviewer_regen_event';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  RESET ROLE;
  total := total + 1;
  SELECT count(*) INTO n FROM public.editorial_events WHERE article_id = art AND event_type = 'ARTICLE_REGENERATED_FROM_EVIDENCE' AND details->>'previous_revision_id' = rev::text AND details ? 'current_fingerprint';
  IF n = 1 THEN pass := pass + 1; ELSE fail := fail || ' ev_regen_row'; END IF;

  ---------------------------------------------------------------- SECURITY
  total := total + 7;
  SET LOCAL ROLE authenticated;   -- reviewer: cannot read the admin-only event log
  SELECT count(*) INTO n FROM public.editorial_events; IF n = 0 THEN pass := pass + 1; ELSE fail := fail || ' reviewer_events'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  SET LOCAL ROLE anon;
  BEGIN PERFORM 1 FROM public.article_responses; fail := fail || ' anon_responses'; EXCEPTION WHEN insufficient_privilege THEN pass := pass + 1; END;
  BEGIN PERFORM 1 FROM public.article_verifications; fail := fail || ' anon_verif'; EXCEPTION WHEN insufficient_privilege THEN pass := pass + 1; END;
  BEGIN PERFORM 1 FROM public.editorial_events; fail := fail || ' anon_events'; EXCEPTION WHEN insufficient_privilege THEN pass := pass + 1; END;
  BEGIN PERFORM 1 FROM public.source_evidence; fail := fail || ' anon_evidence'; EXCEPTION WHEN insufficient_privilege THEN pass := pass + 1; END;
  BEGIN PERFORM 1 FROM public.editorial_activity_log; fail := fail || ' anon_log'; EXCEPTION WHEN insufficient_privilege THEN pass := pass + 1; END;
  SELECT count(*) INTO n FROM public.article_slug_history WHERE article_id <> pub; IF n = 0 THEN pass := pass + 1; ELSE fail := fail || ' anon_history'; END IF;
  RESET ROLE;

  -- Automatic editorial pass (server engine only)
  total := total + 8;
  DELETE FROM public.article_responses WHERE article_id = art;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ed, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN INSERT INTO public.article_responses (article_id, company_id, response_status, origin, searched_locations) VALUES (art, amway, 'no_response', 'automatic', ARRAY['x']); fail := fail || ' client_auto_response';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  BEGIN PERFORM public.engine_auto_verify(art, 'TEST client auto verify'); fail := fail || ' client_auto_verify';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '', true);
  BEGIN INSERT INTO public.article_responses (article_id, company_id, response_status, origin) VALUES (art, amway, 'no_response', 'automatic'); fail := fail || ' auto_noresp_without_search';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  BEGIN INSERT INTO public.article_responses (article_id, company_id, response_status, origin, response_text) VALUES (art, amway, 'received', 'automatic', 'TEST invented'); fail := fail || ' auto_received_without_source';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  BEGIN INSERT INTO public.article_responses (article_id, company_id, response_status, origin, searched_locations) VALUES (art, amway, 'no_response', 'automatic', ARRAY['stored evidence package','https://test.invalid/']); pass := pass + 1;
  EXCEPTION WHEN OTHERS THEN fail := fail || ' auto_noresp:' || SQLERRM; END;
  b := public.article_publication_blockers(art);
  IF NOT ('missing_response_record' = ANY(b)) AND NOT ('response_pending' = ANY(b)) THEN pass := pass + 1; ELSE fail := fail || ' auto_response_counts'; END IF;
  UPDATE public.articles SET state = 'pending_verification' WHERE id = art AND state <> 'pending_verification';
  BEGIN PERFORM public.engine_auto_verify(art, 'TEST automatic verification'); pass := pass + 1;
  EXCEPTION WHEN OTHERS THEN fail := fail || ' auto_verify:' || SQLERRM; END;
  UPDATE public.editorial_settings SET default_article_image_id = m_nc;
  UPDATE public.articles SET state = 'in_review' WHERE id = art;
  BEGIN UPDATE public.articles SET state = 'published' WHERE id = art; fail := fail || ' AUTO_PUBLISHED_WITHOUT_IMAGE';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%no_fallback_image%' THEN pass := pass + 1; ELSE fail := fail || ' auto_pub_err:' || left(SQLERRM, 120); END IF; END;

  RAISE EXCEPTION 'RESULT %/% passed; failures:%', pass, total, fail;
END $$;
