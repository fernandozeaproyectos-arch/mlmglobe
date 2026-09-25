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
     WHERE s.observed_at > now() - interval '14 days'
       AND public.normalize_headline(regexp_replace(s.headline, '[-–—/_]+', ' ', 'g')) = public.normalize_headline(regexp_replace(it->>'title', '[-–—/_]+', ' ', 'g'))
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