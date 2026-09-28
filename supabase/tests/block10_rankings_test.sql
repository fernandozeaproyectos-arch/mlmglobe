-- Block 10: Rankings Phase 1. One DO block that ALWAYS raises at the end, so every temporary row is undone.
-- Output: "RESULT <passed>/<total>; failures: ...". Fictitious, never-public companies only.
DO $$
DECLARE
  ed uuid := gen_random_uuid(); au uuid := gen_random_uuid();
  ca uuid := gen_random_uuid(); cb uuid := gen_random_uuid(); cc uuid := gen_random_uuid(); cd uuid := gen_random_uuid(); ce uuid := gen_random_uuid();
  pass int := 0; total int := 0; fail text := ''; n int; v record; pub1 uuid; pub2 uuid; x numeric; t text;
  PROCEDURE_OK boolean;
BEGIN
  INSERT INTO auth.users (id, instance_id, aud, role, email) VALUES
    (ed, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'editor@block10.test.invalid'),
    (au, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pending@block10.test.invalid');
  INSERT INTO public.profiles (id, full_name, role, active) VALUES (ed, 'TEST Editor', 'editor', true), (au, 'TEST Pending', 'author', false);
  INSERT INTO public.companies (id, legal_name, slug, status) VALUES
    (ca, 'TEST A Corp', 'test-b10-a', 'active'), (cb, 'TEST B Corp', 'test-b10-b', 'active'), (cc, 'TEST C Corp', 'test-b10-c', 'active'),
    (cd, 'TEST D Corp', 'test-b10-d', 'active'), (ce, 'TEST E Corp', 'test-b10-e', 'active');
  INSERT INTO public.company_financials (company_id, fiscal_year, fiscal_year_end, revenue_reported, currency_reported, source_url, source_quality, review_status) VALUES
    (ca, 2024, '2024-12-31', 1000, 'USD', 'https://example.invalid/a', 'A', 'approved'),
    (ca, 2025, '2025-12-31', 1120, 'USD', 'https://example.invalid/a', 'A', 'approved'),
    (cb, 2025, '2025-12-31', 2000, 'USD', 'https://example.invalid/b', 'B', 'approved'),
    (cc, 2025, '2025-12-31', 500, 'USD', 'https://example.invalid/c', 'C', 'approved'),
    (cd, 2025, '2025-12-31', 9999, 'USD', 'https://example.invalid/d', 'D', 'pending'),
    (ce, 2024, '2024-12-31', 800, 'EUR', 'https://example.invalid/e', 'B', 'approved'),
    (ce, 2025, '2025-12-31', NULL, 'EUR', 'https://example.invalid/e', 'B', 'approved');

  -- 1-4 quality/status
  total := total + 4;
  SELECT * INTO v FROM public.global_revenue_preview WHERE company_id = ca AND fiscal_year = 2025;
  IF v.data_status = 'verified' AND 'company_not_public' = ALL(v.ineligible_reasons) THEN pass := pass + 1; ELSE fail := fail || ' 1_A'; END IF;
  SELECT * INTO v FROM public.global_revenue_preview WHERE company_id = cb;
  IF v.data_status = 'officially_reported' THEN pass := pass + 1; ELSE fail := fail || ' 2_B'; END IF;
  SELECT * INTO v FROM public.global_revenue_preview WHERE company_id = cc;
  IF v.data_status = 'industry_reported' THEN pass := pass + 1; ELSE fail := fail || ' 3_C'; END IF;
  SELECT * INTO v FROM public.global_revenue_preview WHERE company_id = cd;
  BEGIN UPDATE public.company_financials SET review_status = 'approved' WHERE company_id = cd; t := 'allowed'; EXCEPTION WHEN OTHERS THEN t := 'blocked'; END;
  IF v.data_status = 'not_eligible' AND 'source_quality_d_e' = ANY(v.ineligible_reasons) AND t = 'blocked' THEN pass := pass + 1; ELSE fail := fail || ' 4_DE'; END IF;

  -- make A/B/C "public" inside this rolled-back session so eligibility/rank can be exercised
  ALTER TABLE public.companies DISABLE TRIGGER USER;
  UPDATE public.companies SET is_public = true WHERE id IN (ca, cb, cc, cd, ce);
  ALTER TABLE public.companies ENABLE TRIGGER USER;

  -- 5 NULL is not 0
  total := total + 1;
  SELECT * INTO v FROM public.global_revenue_preview WHERE company_id = ce AND fiscal_year = 2025;
  IF v.revenue_reported IS NULL AND NOT v.eligible AND 'no_revenue' = ANY(v.ineligible_reasons) AND v.growth_pct IS NULL THEN pass := pass + 1; ELSE fail := fail || ' 5_null'; END IF;
  -- 6/8 consecutive FY + growth, 7 non-comparable
  total := total + 3;
  SELECT * INTO v FROM public.global_revenue_preview WHERE company_id = ca AND fiscal_year = 2025;
  IF v.prev_fiscal_year = 2024 THEN pass := pass + 1; ELSE fail := fail || ' 6_consec'; END IF;
  IF v.growth_status = 'comparable' AND v.growth_pct = 12.0 THEN pass := pass + 1; ELSE fail := fail || ' 8_growth'; END IF;
  INSERT INTO public.company_financials (company_id, fiscal_year, fiscal_year_end, revenue_reported, currency_reported, source_url, source_quality, review_status)
    VALUES (cb, 2024, '2024-12-31', 1500, 'MXN', 'https://example.invalid/b', 'B', 'approved');
  SELECT * INTO v FROM public.global_revenue_preview WHERE company_id = cb AND fiscal_year = 2025;
  IF v.growth_status = 'non_comparable' AND v.growth_pct IS NULL THEN pass := pass + 1; ELSE fail := fail || ' 7_noncomp'; END IF;
  -- 9 USD conversion separate
  total := total + 1;
  BEGIN UPDATE public.company_financials SET revenue_usd = 870 WHERE company_id = ce AND fiscal_year = 2024; t := 'allowed'; EXCEPTION WHEN OTHERS THEN t := 'blocked'; END;
  UPDATE public.company_financials SET revenue_usd = 870, fx_method = 'fiscal_period_average', fx_rate = 1.0875, fx_source = 'TEST central bank average' WHERE company_id = ce AND fiscal_year = 2024;
  SELECT revenue_reported INTO x FROM public.company_financials WHERE company_id = ce AND fiscal_year = 2024;
  IF t = 'blocked' AND x = 800 THEN pass := pass + 1; ELSE fail := fail || ' 9_usd'; END IF;
  -- 10 ranking by revenue_usd
  total := total + 1;
  SELECT string_agg(company_id::text, ',' ORDER BY preview_rank) INTO t FROM public.global_revenue_preview WHERE fiscal_year = 2025 AND eligible AND company_id IN (ca, cb, cc);
  IF t = cb || ',' || ca || ',' || cc THEN pass := pass + 1; ELSE fail := fail || ' 10_order'; END IF;

  -- snapshots, as editor. 11 snapshots, 12 NEW/rank change
  PERFORM set_config('request.jwt.claims', json_build_object('sub', ed, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  total := total + 3;
  pub1 := public.publish_global_revenue(2025);
  SELECT count(*) INTO n FROM public.ranking_snapshots WHERE publication_id = pub1 AND company_id IN (ca, cb, cc, cd, ce);
  IF n = 3 THEN pass := pass + 1; ELSE fail := fail || ' 11_snap(' || n || ')'; END IF;
  RESET ROLE;
  UPDATE public.company_financials SET revenue_reported = 3000 WHERE company_id = ca AND fiscal_year = 2025;
  UPDATE public.company_financials SET currency_reported = 'USD', revenue_reported = 400, review_status = 'approved' WHERE company_id = ce AND fiscal_year = 2025;
  SET LOCAL ROLE authenticated;
  pub2 := public.publish_global_revenue(2025);
  SELECT * INTO v FROM public.ranking_snapshots WHERE publication_id = pub2 AND company_id = ca;
  IF v.rank = 1 AND v.previous_rank = 2 AND v.rank_change = 1 THEN pass := pass + 1; ELSE fail := fail || ' 12_change'; END IF;
  SELECT * INTO v FROM public.ranking_snapshots WHERE publication_id = pub2 AND company_id = ce;
  IF v.is_new THEN pass := pass + 1; ELSE fail := fail || ' 12_new'; END IF;
  total := total + 1;
  BEGIN UPDATE public.ranking_snapshots SET rank = 99 WHERE publication_id = pub1; t := 'allowed'; EXCEPTION WHEN OTHERS THEN t := 'blocked'; END;
  SELECT count(*) INTO n FROM public.ranking_snapshots WHERE publication_id = pub1 AND rank = 99;
  IF n = 0 THEN pass := pass + 1; ELSE fail := fail || ' snap_immutable'; END IF;
  RESET ROLE;

  -- 13 correction request never modifies production
  total := total + 1;
  INSERT INTO public.correction_requests (company_id, field, proposed_value, requester_name, requester_email) VALUES (ca, 'revenue FY2025', '1', 'TEST', 't@example.invalid');
  SET LOCAL ROLE authenticated;
  UPDATE public.correction_requests SET status = 'approved' WHERE company_id = ca;
  RESET ROLE;
  SELECT revenue_reported INTO x FROM public.company_financials WHERE company_id = ca AND fiscal_year = 2025 AND is_current;
  IF x = 3000 THEN pass := pass + 1; ELSE fail := fail || ' 13_corr'; END IF;

  -- 33 anonymous access
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  SET LOCAL ROLE anon;
  total := total + 7;
  BEGIN SELECT count(*) INTO n FROM public.company_financials; t := 'read'; EXCEPTION WHEN OTHERS THEN t := 'blocked'; END;
  IF t = 'blocked' THEN pass := pass + 1; ELSE fail := fail || ' 33_fin_read'; END IF;
  BEGIN INSERT INTO public.company_financials (company_id, fiscal_year, fiscal_year_end, source_quality) VALUES (ca, 2020, '2020-12-31', 'A'); t := 'allowed'; EXCEPTION WHEN OTHERS THEN t := 'blocked'; END;
  IF t = 'blocked' THEN pass := pass + 1; ELSE fail := fail || ' 33_fin_write'; END IF;
  BEGIN INSERT INTO public.ranking_snapshots (company_id, ranking_type, period_label, score_or_value, rank, methodology_version_id, publication_id) SELECT ca, 'global_revenue', 'FY1', 1, 1, id, gen_random_uuid() FROM public.methodology_versions LIMIT 1; t := 'allowed'; EXCEPTION WHEN OTHERS THEN t := 'blocked'; END;
  IF t = 'blocked' THEN pass := pass + 1; ELSE fail := fail || ' 33_snap_write'; END IF;
  BEGIN PERFORM public.publish_global_revenue(2025); t := 'allowed'; EXCEPTION WHEN OTHERS THEN t := 'blocked'; END;
  IF t = 'blocked' THEN pass := pass + 1; ELSE fail := fail || ' 33_publish'; END IF;
  BEGIN SELECT count(*) INTO n FROM public.correction_requests; t := 'read'; EXCEPTION WHEN OTHERS THEN t := 'blocked'; END;
  IF t = 'blocked' THEN pass := pass + 1; ELSE fail := fail || ' 33_corr_read'; END IF;
  BEGIN SELECT count(*) INTO n FROM public.watch_signals; t := CASE WHEN n = 0 THEN 'blocked' ELSE 'read' END; EXCEPTION WHEN OTHERS THEN t := 'blocked'; END;
  IF t = 'blocked' THEN pass := pass + 1; ELSE fail := fail || ' 33_signals'; END IF;
  SELECT count(*) INTO n FROM public.public_global_revenue WHERE company_slug LIKE 'test-b10-%';
  IF n = 4 THEN pass := pass + 1; ELSE fail := fail || ' 33_public_view(' || n || ')'; END IF;
  RESET ROLE;

  -- 34 admin access: pending/inactive account cannot publish or read financials
  PERFORM set_config('request.jwt.claims', json_build_object('sub', au, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  total := total + 2;
  BEGIN PERFORM public.publish_global_revenue(2025); t := 'allowed'; EXCEPTION WHEN OTHERS THEN t := 'blocked'; END;
  IF t = 'blocked' THEN pass := pass + 1; ELSE fail := fail || ' 34_publish'; END IF;
  SELECT count(*) INTO n FROM public.company_financials;
  IF n = 0 THEN pass := pass + 1; ELSE fail := fail || ' 34_read'; END IF;
  RESET ROLE;

  RAISE EXCEPTION 'RESULT %/%; failures:%', pass, total, CASE WHEN fail = '' THEN ' none' ELSE fail END;
END $$;
