-- Publication-readiness operational test on the real FTC–Amway draft. One DO block that ALWAYS raises at the end,
-- so every change (temp users, response rows, media, state changes) is undone. No AI, no email, no publication.
-- Output: "RESULT <passed>/<total>; failures: ...; findings: ..." — findings are current behaviours that are gaps, not test errors.
DO $$
DECLARE
  art uuid := '99a9cbe3-069d-468f-950f-60a694617474'; amway uuid := '60c5a633-fc64-4019-9dfe-a33416b3f533';
  ed uuid := gen_random_uuid(); rv uuid := gen_random_uuid(); m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid();
  pass int := 0; total int := 0; fail text := ''; find text := ''; b text[]; n int; t text; ok boolean;
BEGIN
  INSERT INTO auth.users (id, instance_id, aud, role, email) VALUES
    (ed, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'editor@block8.test.invalid'),
    (rv, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'reviewer@block8.test.invalid');
  INSERT INTO public.profiles (id, full_name, role, active) VALUES (ed, 'TEST Editor', 'editor', true), (rv, 'TEST Reviewer', 'reviewer', true);

  -- 1-2 stored-evidence verification
  total := total + 2;
  SELECT count(*) INTO n FROM public.source_evidence WHERE signal_id='ccc6c741-fa4a-45f6-b5a8-de0ccd2d012d' AND (body_text ILIKE '%District Court for the Western District of Washington%' OR body_text LIKE '%WESTERN DISTRICT OF WASHINGTON%');
  IF n = 3 THEN pass := pass + 1; ELSE fail := fail || ' evid_wdwa(' || n || ')'; END IF;
  SELECT count(*) INTO n FROM public.source_evidence WHERE evidence_kind='full_source' AND signal_id='ccc6c741-fa4a-45f6-b5a8-de0ccd2d012d' AND body_text LIKE '%Commission vote authorizing staff to file the complaint and stipulated final order was 2-0%';
  IF n = 1 THEN pass := pass + 1; ELSE fail := fail || ' evid_vote'; END IF;

  -- act as editor
  PERFORM set_config('request.jwt.claim.sub', ed::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ed, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- 3-7 response-request workflow (test row, never sent)
  total := total + 5;
  SELECT response_required INTO ok FROM public.article_companies WHERE article_id = art AND company_id = amway;
  IF ok THEN pass := pass + 1; ELSE fail := fail || ' resp_required'; END IF;
  INSERT INTO public.article_responses (article_id, company_id, response_status, requested_at, internal_notes)
    VALUES (art, amway, 'requested', now(), 'TEST ONLY — method: email; contact: press office (not sent)');
  pass := pass + 1;
  BEGIN UPDATE public.article_responses SET response_status='received', received_at=now() WHERE article_id=art; fail := fail || ' received_without_text';
  EXCEPTION WHEN check_violation THEN pass := pass + 1; END;
  UPDATE public.article_responses SET response_status='received', received_at=now(), response_text='TEST ONLY' WHERE article_id=art;
  -- 0023: a received response is final; it cannot be downgraded to declined/no_response
  BEGIN UPDATE public.article_responses SET response_status='declined' WHERE article_id=art; fail := fail || ' received_downgraded';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  -- no-response before any request
  DELETE FROM public.article_responses WHERE article_id = art;
  BEGIN
    INSERT INTO public.article_responses (article_id, company_id, response_status) VALUES (art, amway, 'no_response');
    find := find || ' no_response_without_request_ALLOWED'; fail := fail || ' no_response_without_request';
    b := public.article_publication_blockers(art);
    IF NOT ('missing_response_record' = ANY(b)) THEN find := find || ' +satisfies_response_blocker'; END IF;
    DELETE FROM public.article_responses WHERE article_id = art;
    pass := pass + 1; -- behaviour observed and recorded
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  total := total + 1;
  b := public.article_publication_blockers(art);
  IF 'missing_response_record' = ANY(b) THEN pass := pass + 1; ELSE fail := fail || ' resp_blocker_back'; END IF;

  -- 8-12 cover image workflow (test metadata only; no real file)
  total := total + 5;
  INSERT INTO public.media_assets (id, storage_path, rights_basis, credit, alt_en, alt_es, mime_type)
    VALUES (m1, 'block8-test/one.jpg', 'TEST — externally referenced, rights NOT confirmed', 'TEST credit', 'TEST alt text', 'TEST alt', 'image/jpeg'),
           (m2, 'block8-test/two.jpg', 'TEST — owned', 'TEST credit 2', NULL, NULL, 'image/jpeg');
  UPDATE public.articles SET featured_image_id = m1 WHERE id = art;
  b := public.article_publication_blockers(art);
  IF NOT ('no_fallback_image' = ANY(b)) THEN pass := pass + 1; ELSE fail := fail || ' attach'; END IF;
  total := total + 1;  -- 0023: rights NOT confirmed never satisfies the image requirement
  IF 'featured_image_rights_not_confirmed' = ANY(b) THEN pass := pass + 1; ELSE fail := fail || ' unconfirmed_rights_accepted'; END IF;
  UPDATE public.articles SET featured_image_id = m2 WHERE id = art;  -- replace
  b := public.article_publication_blockers(art);
  IF 'featured_image_alt_missing' = ANY(b) THEN pass := pass + 1; ELSE fail := fail || ' alt_required'; END IF;
  UPDATE public.articles SET featured_image_id = NULL WHERE id = art;  -- remove
  b := public.article_publication_blockers(art);
  IF 'no_fallback_image' = ANY(b) THEN pass := pass + 1; ELSE fail := fail || ' remove'; END IF;
  RESET ROLE;  -- the activity log is admin-only; read it with the privileged runner
  SELECT count(*) INTO n FROM public.editorial_activity_log WHERE table_name='media_assets' AND actor_id=ed;
  IF n = 2 THEN pass := pass + 1; ELSE fail := fail || ' media_logged(' || n || ')'; END IF;
  SELECT count(*) INTO n FROM public.editorial_activity_log WHERE table_name='article_responses' AND actor_id=ed;
  IF n >= 2 THEN pass := pass + 1; ELSE fail := fail || ' resp_logged(' || n || ')'; END IF;
  SET LOCAL ROLE authenticated;

  -- 13-17 verification stage + publication gate
  total := total + 5;
  UPDATE public.articles SET state='in_review' WHERE id = art;   -- skip verification
  b := public.article_publication_blockers(art);
  IF 'enhanced_requires_pending_verification' = ANY(b) THEN pass := pass + 1; ELSE fail := fail || ' bypass'; END IF;
  BEGIN UPDATE public.articles SET state='published' WHERE id = art; fail := fail || ' PUBLISHED';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%cannot enter state published%' THEN pass := pass + 1; ELSE fail := fail || ' pub_err:' || SQLERRM; END IF; END;
  UPDATE public.articles SET state='pending_verification' WHERE id = art;
  UPDATE public.articles SET state='in_review' WHERE id = art;
  b := public.article_publication_blockers(art);
  IF NOT ('enhanced_requires_pending_verification' = ANY(b)) THEN pass := pass + 1; ELSE fail := fail || ' verif_stage'; END IF;
  total := total + 1;  -- 0023: passing through the stage is not a sign-off
  IF 'verification_not_completed' = ANY(b) THEN pass := pass + 1; ELSE fail := fail || ' stage_counts_as_signoff'; END IF;
  IF 'unresolved_verification_notes' = ANY(b) AND 'no_fallback_image' = ANY(b) AND 'missing_response_record' = ANY(b) THEN pass := pass + 1; ELSE fail := fail || ' blockers:' || b::text; END IF;
  BEGIN UPDATE public.articles SET state='scheduled', scheduled_for = now() + interval '1 day' WHERE id = art; fail := fail || ' SCHEDULED';
  EXCEPTION WHEN OTHERS THEN pass := pass + 1; END;
  SELECT count(*) INTO n FROM public.article_state_history WHERE article_id = art AND changed_by = ed;
  total := total + 1; IF n = 3 THEN pass := pass + 1; ELSE fail := fail || ' state_hist(' || n || ')'; END IF;

  -- 18-19 headline + slug editable before publication
  total := total + 2;
  UPDATE public.articles SET title = 'TEST headline', slug = 'test-slug-block8' WHERE id = art;
  SELECT count(*) INTO n FROM public.articles WHERE id = art AND title='TEST headline' AND slug='test-slug-block8';
  IF n = 1 THEN pass := pass + 1; ELSE fail := fail || ' manual_edit'; END IF;
  SELECT count(*) INTO n FROM pg_constraint WHERE conname='articles_language_slug' AND contype='u';
  IF n = 1 THEN pass := pass + 1; ELSE fail := fail || ' slug_unique'; END IF;

  -- 20 reviewer: can read revisions, cannot write them, cannot delete responses
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', rv::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', rv, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  total := total + 3;
  SELECT count(*) INTO n FROM public.article_revisions WHERE article_id = art; IF n = 1 THEN pass := pass + 1; ELSE fail := fail || ' rv_read'; END IF;
  BEGIN INSERT INTO public.article_revisions (article_id, title, body_html, slug, reason, created_by) VALUES (art, 'x', 'x', 'x', 'TEST reviewer', rv); fail := fail || ' rv_insert';
  EXCEPTION WHEN insufficient_privilege THEN pass := pass + 1; END;
  BEGIN UPDATE public.article_revisions SET title='x'; fail := fail || ' rv_update';
  EXCEPTION WHEN insufficient_privilege THEN pass := pass + 1; END;

  -- 21-25 public visitor
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', '', true); PERFORM set_config('request.jwt.claims', '', true);
  SET LOCAL ROLE anon;
  total := total + 5;
  SELECT count(*) INTO n FROM public.articles; IF n = 0 THEN pass := pass + 1; ELSE fail := fail || ' anon_article'; END IF;
  BEGIN PERFORM 1 FROM public.source_evidence; fail := fail || ' anon_evidence'; EXCEPTION WHEN insufficient_privilege THEN pass := pass + 1; END;
  BEGIN PERFORM 1 FROM public.article_revisions; fail := fail || ' anon_revisions'; EXCEPTION WHEN insufficient_privilege THEN pass := pass + 1; END;
  BEGIN PERFORM 1 FROM public.article_responses; fail := fail || ' anon_responses'; EXCEPTION WHEN insufficient_privilege THEN pass := pass + 1; END;
  BEGIN PERFORM 1 FROM public.editorial_activity_log; fail := fail || ' anon_log'; EXCEPTION WHEN insufficient_privilege THEN pass := pass + 1; END;
  RESET ROLE;

  -- 26 revision distinct from current, has timestamp + actor
  total := total + 1;
  SELECT count(*) INTO n FROM public.article_revisions r JOIN public.articles a ON a.id = r.article_id
   WHERE md5(r.body_html) = '7af7c881b8fba60e494d763932bde342' AND md5(r.body_html) <> md5(a.body_html) AND r.created_at IS NOT NULL AND r.created_by IS NOT NULL;
  IF n = 1 THEN pass := pass + 1; ELSE fail := fail || ' revision'; END IF;

  RAISE EXCEPTION 'RESULT %/% passed; failures:%; findings:%', pass, total, fail, find;
END $$;
