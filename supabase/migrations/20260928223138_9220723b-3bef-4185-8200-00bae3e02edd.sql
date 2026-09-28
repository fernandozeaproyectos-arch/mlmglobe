
CREATE OR REPLACE FUNCTION public.publish_global_revenue(p_fiscal_year int) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE pub uuid := gen_random_uuid(); mv uuid; prev uuid; n int;
BEGIN
  IF NOT private.role_in('{admin,editor}'::user_role[]) THEN RAISE EXCEPTION 'not_authorized'; END IF;
  SELECT id INTO mv FROM methodology_versions WHERE ranking_type = 'global_revenue' ORDER BY effective_date DESC, created_at DESC LIMIT 1;
  SELECT publication_id INTO prev FROM ranking_snapshots WHERE ranking_type = 'global_revenue' AND period_label = 'FY' || p_fiscal_year ORDER BY published_at DESC LIMIT 1;
  INSERT INTO ranking_snapshots (company_id, ranking_type, period_label, score_or_value, rank, previous_rank, rank_change, is_new, methodology_version_id, publication_id, details, published_by)
  SELECT v.company_id, 'global_revenue', 'FY' || p_fiscal_year, v.revenue_usd, v.preview_rank, o.rank,
    CASE WHEN o.rank IS NOT NULL THEN o.rank - v.preview_rank END, o.rank IS NULL AND prev IS NOT NULL, mv, pub,
    jsonb_build_object('fiscal_year', v.fiscal_year, 'fiscal_year_end', v.fiscal_year_end, 'revenue_reported', v.revenue_reported,
      'currency_reported', v.currency_reported, 'growth_pct', v.growth_pct, 'growth_status', v.growth_status, 'data_status', v.data_status,
      'source_url', v.source_url, 'sec_filed', v.origin = 'sec_edgar', 'form_type', v.form_type, 'accession_number', v.accession_number,
      'filing_date', v.filing_date, 'fx_method', v.fx_method, 'fx_rate', v.fx_rate, 'fx_source', v.fx_source), auth.uid()
  FROM global_revenue_preview v
  LEFT JOIN ranking_snapshots o ON o.publication_id = prev AND o.company_id = v.company_id
  WHERE v.fiscal_year = p_fiscal_year AND v.eligible;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RAISE EXCEPTION 'nothing_eligible: no eligible companies for FY%', p_fiscal_year; END IF;
  INSERT INTO editorial_activity_log (actor_id, action, table_name, new_snapshot)
    VALUES (auth.uid(), 'GLOBAL_REVENUE_PUBLISHED', 'ranking_snapshots', jsonb_build_object('publication_id', pub, 'fiscal_year', p_fiscal_year, 'companies', n));
  RETURN pub;
END $$;
REVOKE ALL ON FUNCTION public.publish_global_revenue(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_global_revenue(int) TO authenticated;
