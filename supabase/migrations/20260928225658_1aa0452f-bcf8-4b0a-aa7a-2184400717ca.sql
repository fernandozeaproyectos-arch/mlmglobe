DROP VIEW public.public_global_revenue;
CREATE VIEW public.public_global_revenue WITH (security_invoker = true) AS
SELECT s.period_label, (s.details->>'fiscal_year')::int AS fiscal_year, s.rank, s.previous_rank, s.rank_change, s.is_new,
  s.score_or_value AS revenue_usd, s.details, s.published_at,
  private.company_slug_public(s.company_id) AS company_slug,
  (private.company_fact_public_value(s.company_id, 'legal_name') #>> '{}') AS legal_name,
  (private.company_fact_public_value(s.company_id, 'trade_name') #>> '{}') AS trade_name,
  m.version AS methodology_version
FROM public.ranking_snapshots s
JOIN public.methodology_versions m ON m.id = s.methodology_version_id
WHERE s.ranking_type = 'global_revenue'
  AND private.company_public(s.company_id)
  AND s.publication_id = (SELECT s2.publication_id FROM public.ranking_snapshots s2 WHERE s2.ranking_type = 'global_revenue' AND s2.period_label = s.period_label ORDER BY s2.published_at DESC LIMIT 1);
GRANT SELECT ON public.public_global_revenue TO anon, authenticated;