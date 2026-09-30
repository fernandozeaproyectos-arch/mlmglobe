CREATE OR REPLACE FUNCTION public.import_company_evidence(p_batch uuid, p_file text, p_authorizer uuid, p_sources jsonb, p_facts jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_log jsonb; s jsonb; f jsonb; v_sid uuid; v_map jsonb := '{}'; v_co record; v_field text; v_act text;
  v_val text; v_cur text; v_new text; v_country uuid; v_iso text; v_id uuid; v_ex jsonb := '[]';
  v_created_src jsonb := '[]'; v_ev jsonb := '[]'; v_mk jsonb := '[]'; v_prev jsonb := '[]';
  v_ok int := 0; v_src_id text; v_policy evidence_policy; v_note text;
BEGIN
  IF p_batch IS NULL OR p_authorizer IS NULL THEN RAISE EXCEPTION 'batch and authorizer required'; END IF;
  INSERT INTO company_import_batches(id, file_name, counts)
    VALUES (p_batch, p_file, jsonb_build_object('kind','evidence_import','created_sources','[]'::jsonb,'evidence','[]'::jsonb,'markets','[]'::jsonb,'previous','[]'::jsonb))
    ON CONFLICT (id) DO NOTHING;
  SELECT counts INTO v_log FROM company_import_batches WHERE id = p_batch;
  IF v_log->>'kind' IS DISTINCT FROM 'evidence_import' THEN RAISE EXCEPTION 'batch % is not an evidence import', p_batch; END IF;
  v_note := format('Batch %s (%s): batch_editorial_authorization by MLMGlobe owner based on external research; not individual URL review.', p_batch, p_file);

  -- sources: reuse by normalized URL, else create verified
  FOR s IN SELECT * FROM jsonb_array_elements(p_sources) LOOP
    BEGIN
      SELECT id INTO v_sid FROM sources WHERE normalize_url(url) = normalize_url(s->>'url') LIMIT 1;
      IF v_sid IS NULL THEN
        SELECT id INTO v_co FROM companies WHERE external_id = (s->>'canonical_id')::int;
        INSERT INTO sources(company_id,url,normalized_hostname,publication_name,source_title,source_type,tier,retrieved_date,source_language,verification_status,verified_by,verified_at,internal_notes,created_by)
        VALUES ((SELECT id FROM companies WHERE external_id = (s->>'canonical_id')::int), s->>'url', normalize_hostname(s->>'url'),
          coalesce(nullif(s->>'publication_name',''), normalize_hostname(s->>'url')), nullif(s->>'source_title',''),
          (s->>'source_type')::source_type, (s->>'tier')::source_tier, coalesce((s->>'retrieved_date')::date, current_date),
          coalesce(nullif(s->>'language',''),'en'), 'verified', p_authorizer, now(),
          concat_ws(E'\n', v_note, 'Quality: '||(s->>'quality'), 'Excerpt: '||(s->>'excerpt'), 'Notes: '||(s->>'notes')), p_authorizer)
        RETURNING id INTO v_sid;
        v_created_src := v_created_src || to_jsonb(v_sid);
      END IF;
      v_map := v_map || jsonb_build_object(s->>'source_id', v_sid);
    EXCEPTION WHEN OTHERS THEN
      v_ex := v_ex || jsonb_build_object('source_id', s->>'source_id', 'error', SQLERRM);
    END;
    v_sid := NULL;
  END LOOP;

  FOR f IN SELECT * FROM jsonb_array_elements(p_facts) LOOP
    BEGIN
      SELECT * INTO v_co FROM companies WHERE external_id = (f->>'canonical_id')::int AND slug = f->>'slug';
      IF NOT FOUND THEN RAISE EXCEPTION 'company id/slug mismatch'; END IF;
      v_field := f->>'field'; v_act := upper(f->>'action'); v_val := btrim(f->>'value');
      IF v_act NOT IN ('ADD','CONFIRM','REPLACE') THEN RAISE EXCEPTION 'invalid action %', v_act; END IF;
      IF jsonb_array_length(coalesce(f->'source_ids','[]')) = 0 THEN RAISE EXCEPTION 'no sources'; END IF;
      FOR v_src_id IN SELECT jsonb_array_elements_text(f->'source_ids') LOOP
        IF NOT v_map ? v_src_id THEN RAISE EXCEPTION 'unknown or failed source %', v_src_id; END IF;
      END LOOP;

      IF v_field = 'markets' THEN
        FOR v_iso IN SELECT upper(btrim(x)) FROM unnest(string_to_array(v_val, ';')) x WHERE btrim(x) <> '' LOOP
          SELECT id INTO v_country FROM countries WHERE iso_code = v_iso;
          IF v_country IS NULL THEN RAISE EXCEPTION 'unknown ISO %', v_iso; END IF;
          IF NOT EXISTS (SELECT 1 FROM company_markets WHERE company_id = v_co.id AND country_id = v_country) THEN
            INSERT INTO company_markets(company_id,country_id,status,source_id,created_by)
              VALUES (v_co.id, v_country, 'operating', (v_map->>(f->'source_ids'->>0))::uuid, p_authorizer) RETURNING id INTO v_id;
            v_mk := v_mk || to_jsonb(v_id);
          END IF;
        END LOOP;
      ELSE
        SELECT evidence_policy INTO v_policy FROM company_fact_fields WHERE key = v_field AND storage = 'core_column';
        IF NOT FOUND THEN RAISE EXCEPTION 'unmappable field %', v_field; END IF;
        v_cur := CASE v_field
          WHEN 'founded_year' THEN v_co.founded_year::text WHEN 'category' THEN v_co.category
          WHEN 'legal_name' THEN v_co.legal_name WHEN 'status' THEN v_co.status::text WHEN 'trade_name' THEN v_co.trade_name
          WHEN 'origin_country' THEN (SELECT iso_code FROM countries WHERE id = v_co.origin_country_id)
          WHEN 'parent_company' THEN (SELECT slug FROM companies WHERE id = v_co.parent_company_id) END;
        v_new := CASE WHEN v_field IN ('origin_country') THEN upper(v_val) ELSE v_val END;
        IF v_act = 'CONFIRM' AND v_cur IS DISTINCT FROM v_new THEN RAISE EXCEPTION 'CONFIRM mismatch: current %', coalesce(v_cur,'null'); END IF;
        IF v_act = 'ADD' AND v_cur IS NOT NULL AND v_cur <> v_new THEN RAISE EXCEPTION 'ADD conflict: current % (use REPLACE)', v_cur; END IF;
        IF v_cur IS DISTINCT FROM v_new THEN
          v_prev := v_prev || jsonb_build_object('company_id', v_co.id, 'field', v_field, 'previous', v_cur, 'new', v_new, 'display', f->>'display_value', 'fact_id', f->>'fact_id');
          CASE v_field
            WHEN 'founded_year' THEN UPDATE companies SET founded_year = v_new::int WHERE id = v_co.id;
            WHEN 'category' THEN UPDATE companies SET category = v_new WHERE id = v_co.id;
            WHEN 'legal_name' THEN UPDATE companies SET legal_name = v_new WHERE id = v_co.id;
            WHEN 'trade_name' THEN UPDATE companies SET trade_name = v_new WHERE id = v_co.id;
            WHEN 'status' THEN UPDATE companies SET status = v_new::company_status WHERE id = v_co.id;
            WHEN 'origin_country' THEN UPDATE companies SET origin_country_id = (SELECT id FROM countries WHERE iso_code = v_new) WHERE id = v_co.id;
            WHEN 'parent_company' THEN UPDATE companies SET parent_company_id = (SELECT id FROM companies WHERE slug = v_new) WHERE id = v_co.id;
          END CASE;
          IF v_field IN ('origin_country','parent_company') AND company_fact_raw_value(v_co.id, v_field) IS NULL THEN RAISE EXCEPTION 'unknown reference %', v_new; END IF;
        END IF;
        FOR v_src_id IN SELECT jsonb_array_elements_text(f->'source_ids') LOOP
          IF NOT source_satisfies_policy((v_map->>v_src_id)::uuid, v_co.id, v_policy) THEN RAISE EXCEPTION 'source % does not satisfy % policy', v_src_id, v_policy; END IF;
          IF NOT EXISTS (SELECT 1 FROM company_fact_sources WHERE company_id = v_co.id AND field_key = v_field AND source_id = (v_map->>v_src_id)::uuid) THEN
            INSERT INTO company_fact_sources(company_id, field_key, source_id, note, created_by)
              VALUES (v_co.id, v_field, (v_map->>v_src_id)::uuid, v_note || ' Fact '||coalesce(f->>'fact_id',''), p_authorizer) RETURNING id INTO v_id;
            v_ev := v_ev || to_jsonb(v_id);
          END IF;
        END LOOP;
      END IF;
      v_ok := v_ok + 1;
    EXCEPTION WHEN OTHERS THEN
      v_ex := v_ex || jsonb_build_object('fact_id', f->>'fact_id', 'canonical_id', f->>'canonical_id', 'field', f->>'field', 'error', SQLERRM);
    END;
  END LOOP;

  UPDATE company_import_batches SET counts = counts
    || jsonb_build_object('created_sources', (counts->'created_sources') || v_created_src, 'evidence', (counts->'evidence') || v_ev,
       'markets', (counts->'markets') || v_mk, 'previous', (counts->'previous') || v_prev, 'last_run', now(), 'last_exceptions', v_ex)
    WHERE id = p_batch;
  RETURN jsonb_build_object('batch', p_batch, 'facts_ok', v_ok, 'sources_created', jsonb_array_length(v_created_src),
    'evidence_created', jsonb_array_length(v_ev), 'markets_created', jsonb_array_length(v_mk), 'values_changed', jsonb_array_length(v_prev), 'exceptions', v_ex);
END $$;

CREATE OR REPLACE FUNCTION public.rollback_company_evidence(p_batch uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_log jsonb; p jsonb; v_srcs int;
BEGIN
  SELECT counts INTO v_log FROM company_import_batches WHERE id = p_batch AND counts->>'kind' = 'evidence_import';
  IF NOT FOUND THEN RAISE EXCEPTION 'evidence batch % not found', p_batch; END IF;
  DELETE FROM company_fact_sources WHERE id IN (SELECT jsonb_array_elements_text(v_log->'evidence')::uuid);
  DELETE FROM company_markets WHERE id IN (SELECT jsonb_array_elements_text(v_log->'markets')::uuid);
  FOR p IN SELECT e FROM jsonb_array_elements(v_log->'previous') WITH ORDINALITY t(e, n) ORDER BY n DESC LOOP
    CASE p->>'field'
      WHEN 'founded_year' THEN UPDATE companies SET founded_year = (p->>'previous')::int WHERE id = (p->>'company_id')::uuid;
      WHEN 'category' THEN UPDATE companies SET category = p->>'previous' WHERE id = (p->>'company_id')::uuid;
      WHEN 'legal_name' THEN UPDATE companies SET legal_name = p->>'previous' WHERE id = (p->>'company_id')::uuid;
      WHEN 'trade_name' THEN UPDATE companies SET trade_name = p->>'previous' WHERE id = (p->>'company_id')::uuid;
      WHEN 'status' THEN UPDATE companies SET status = (p->>'previous')::company_status WHERE id = (p->>'company_id')::uuid;
      WHEN 'origin_country' THEN UPDATE companies SET origin_country_id = (SELECT id FROM countries WHERE iso_code = p->>'previous') WHERE id = (p->>'company_id')::uuid;
      WHEN 'parent_company' THEN UPDATE companies SET parent_company_id = (SELECT id FROM companies WHERE slug = p->>'previous') WHERE id = (p->>'company_id')::uuid;
    END CASE;
  END LOOP;
  DELETE FROM sources s WHERE s.id IN (SELECT jsonb_array_elements_text(v_log->'created_sources')::uuid)
    AND NOT EXISTS (SELECT 1 FROM company_fact_sources x WHERE x.source_id = s.id)
    AND NOT EXISTS (SELECT 1 FROM company_markets x WHERE x.source_id = s.id)
    AND NOT EXISTS (SELECT 1 FROM article_sources x WHERE x.source_id = s.id);
  GET DIAGNOSTICS v_srcs = ROW_COUNT;
  DELETE FROM company_import_batches WHERE id = p_batch;
  RETURN jsonb_build_object('batch', p_batch, 'evidence_removed', jsonb_array_length(v_log->'evidence'), 'markets_removed', jsonb_array_length(v_log->'markets'),
    'values_restored', jsonb_array_length(v_log->'previous'), 'sources_removed', v_srcs);
END $$;

REVOKE ALL ON FUNCTION public.import_company_evidence(uuid,text,uuid,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rollback_company_evidence(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_company_evidence(uuid,text,uuid,jsonb,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.rollback_company_evidence(uuid) TO service_role;