CREATE OR REPLACE FUNCTION public.public_revenue_ranking(p_year integer DEFAULT NULL, p_slug text DEFAULT NULL)
RETURNS TABLE(fiscal_year integer, rank integer, rank_change integer, is_new boolean, trade_name text, company_slug text, revenue_usd numeric, details jsonb, methodology_version text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT v.fiscal_year, v.rank::int, v.rank_change::int, v.is_new, v.trade_name, v.company_slug, v.revenue_usd,
    jsonb_build_object('revenue_reported', v.details->'revenue_reported', 'currency_reported', v.details->'currency_reported',
      'growth_pct', CASE WHEN v.details->>'growth_status' = 'comparable' THEN v.details->'growth_pct' END,
      'data_status', v.details->'data_status', 'source_url', v.details->'source_url',
      'sec_filed', v.details->'sec_filed', 'form_type', v.details->'form_type'),
    v.methodology_version
  FROM public.public_global_revenue v
  WHERE (p_year IS NULL OR v.fiscal_year = p_year) AND (p_slug IS NULL OR v.company_slug = p_slug)
  ORDER BY v.fiscal_year DESC, v.rank
  LIMIT 100
$$;
REVOKE ALL ON FUNCTION public.public_revenue_ranking(integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_revenue_ranking(integer, text) TO anon, authenticated, service_role;
REVOKE SELECT ON public.public_global_revenue FROM anon, authenticated;