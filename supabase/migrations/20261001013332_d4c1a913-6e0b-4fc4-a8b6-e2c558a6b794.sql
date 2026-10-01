INSERT INTO public.methodology_versions (id, ranking_type, version, effective_date, description_en, description_es) VALUES
('6f2a0d1e-0f25-4c11-9a01-2025f0000001','global_revenue','FY2025-SEC-USD-1','2026-10-01',
 'This ranking compares consolidated FY2025 revenue for direct selling companies whose annual results are available in SEC filings and reported in USD. It is not a comprehensive ranking of the global direct selling industry. Companies without comparable USD figures are excluded.',
 'Este ranking compara los ingresos consolidados FY2025 de compañías de venta directa cuyos resultados anuales están disponibles en documentos presentados ante la SEC y reportados en USD. No es un ranking completo de la industria global de venta directa. Se excluyen las compañías que no cuentan con cifras comparables en USD.');

INSERT INTO public.ranking_snapshots (company_id, ranking_type, period_label, score_or_value, rank, previous_rank, rank_change, is_new, methodology_version_id, publication_id, details, published_by)
SELECT v.company_id, 'global_revenue', 'FY2025', v.revenue_usd, v.preview_rank, NULL, NULL, false,
  '6f2a0d1e-0f25-4c11-9a01-2025f0000001', '6f2a0d1e-0f25-4c11-9a01-2025f00000aa',
  jsonb_build_object('fiscal_year', v.fiscal_year, 'fiscal_year_end', v.fiscal_year_end, 'revenue_reported', v.revenue_reported,
    'currency_reported', v.currency_reported, 'growth_pct', v.growth_pct, 'growth_status', v.growth_status, 'data_status', v.data_status,
    'source_url', v.source_url, 'sec_filed', true, 'form_type', v.form_type, 'accession_number', v.accession_number,
    'filing_date', v.filing_date, 'display_name', COALESCE(v.trade_name, v.legal_name)), NULL
FROM public.global_revenue_preview v
WHERE v.fiscal_year = 2025 AND v.eligible AND v.currency_reported = 'USD' AND v.origin = 'sec_edgar';

CREATE OR REPLACE VIEW public.public_global_revenue AS
 SELECT s.period_label,
    ((s.details ->> 'fiscal_year'::text))::integer AS fiscal_year,
    s.rank, s.previous_rank, s.rank_change, s.is_new,
    s.score_or_value AS revenue_usd,
    s.details,
    s.published_at,
    private.company_slug_public(s.company_id) AS company_slug,
    (private.company_fact_public_value(s.company_id, 'legal_name'::text) #>> '{}'::text[]) AS legal_name,
    COALESCE(private.company_fact_public_value(s.company_id, 'trade_name'::text) #>> '{}'::text[], s.details ->> 'display_name') AS trade_name,
    m.version AS methodology_version
   FROM ranking_snapshots s
     JOIN methodology_versions m ON m.id = s.methodology_version_id
  WHERE s.ranking_type = 'global_revenue'::text AND s.publication_id = (SELECT s2.publication_id FROM ranking_snapshots s2
          WHERE s2.ranking_type = 'global_revenue'::text AND s2.period_label = s.period_label ORDER BY s2.published_at DESC LIMIT 1);