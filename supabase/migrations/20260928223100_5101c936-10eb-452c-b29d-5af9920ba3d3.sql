
ALTER TABLE public.companies ADD COLUMN sec_cik text CHECK (sec_cik IS NULL OR sec_cik ~ '^[0-9]{10}$');

CREATE TABLE public.methodology_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ranking_type text NOT NULL CHECK (ranking_type IN ('global_revenue')),
  version text NOT NULL,
  effective_date date NOT NULL,
  description_en text NOT NULL,
  description_es text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ranking_type, version)
);
GRANT SELECT ON public.methodology_versions TO anon, authenticated;
GRANT INSERT, UPDATE ON public.methodology_versions TO authenticated;
GRANT ALL ON public.methodology_versions TO service_role;
ALTER TABLE public.methodology_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY mv_read ON public.methodology_versions FOR SELECT USING (true);
CREATE POLICY mv_ins ON public.methodology_versions FOR INSERT TO authenticated WITH CHECK (private.role_in('{admin}'::user_role[]));
CREATE POLICY mv_upd ON public.methodology_versions FOR UPDATE TO authenticated USING (private.role_in('{admin}'::user_role[]));
INSERT INTO public.methodology_versions (ranking_type, version, effective_date, description_en, description_es) VALUES
('global_revenue','1.0','2026-09-28',
 'Companies ordered by documented annual revenue for one fiscal year, converted to USD using the average exchange rate for that fiscal period. Only sources of quality A (Verified), B (Officially Reported) or C (Industry Reported) are eligible. Growth is calculated only between consecutive, comparable fiscal years in the reported currency.',
 'Compañías ordenadas por ingresos anuales documentados de un ejercicio fiscal, convertidos a USD con el tipo de cambio promedio del periodo fiscal. Solo son elegibles fuentes de calidad A (Verificado), B (Reportado oficialmente) o C (Reportado por la industria). El crecimiento solo se calcula entre ejercicios consecutivos y comparables, en la moneda reportada.');

CREATE TABLE public.company_financials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  fiscal_year int NOT NULL CHECK (fiscal_year BETWEEN 1950 AND 2100),
  fiscal_year_start date,
  fiscal_year_end date NOT NULL,
  revenue_reported numeric CHECK (revenue_reported IS NULL OR revenue_reported >= 0),
  currency_reported text CHECK (currency_reported IS NULL OR currency_reported ~ '^[A-Z]{3}$'),
  revenue_usd numeric CHECK (revenue_usd IS NULL OR revenue_usd >= 0),
  fx_method text CHECK (fx_method IS NULL OR fx_method IN ('not_needed','fiscal_period_average','other_documented')),
  fx_rate numeric CHECK (fx_rate IS NULL OR fx_rate > 0),
  fx_source text,
  source_id uuid REFERENCES public.sources(id) ON DELETE RESTRICT,
  source_url text CHECK (source_url IS NULL OR source_url ~ '^https?://'),
  source_quality text NOT NULL CHECK (source_quality IN ('A','B','C','D','E')),
  review_status text NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending','approved','needs_review','rejected')),
  reporting_basis text NOT NULL DEFAULT 'consolidated',
  is_current boolean NOT NULL DEFAULT true,
  origin text NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual','sec_edgar')),
  form_type text,
  filing_date date,
  accession_number text CHECK (accession_number IS NULL OR accession_number ~ '^[0-9]{10}-[0-9]{2}-[0-9]{6}$'),
  taxonomy text,
  xbrl_concept text,
  review_reason text,
  notes text,
  retrieved_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (fiscal_year_start IS NULL OR fiscal_year_start < fiscal_year_end),
  CHECK (currency_reported IS DISTINCT FROM 'USD' OR revenue_usd IS NULL OR revenue_usd = revenue_reported)
);
CREATE UNIQUE INDEX company_financials_one_current ON public.company_financials (company_id, fiscal_year) WHERE is_current;
CREATE UNIQUE INDEX company_financials_filing ON public.company_financials (company_id, fiscal_year_end, accession_number, xbrl_concept) WHERE accession_number IS NOT NULL;
GRANT SELECT, INSERT, UPDATE ON public.company_financials TO authenticated;
GRANT ALL ON public.company_financials TO service_role;
ALTER TABLE public.company_financials ENABLE ROW LEVEL SECURITY;
CREATE POLICY cf_read ON public.company_financials FOR SELECT TO authenticated USING (private.role_in('{admin,editor,reviewer}'::user_role[]));
CREATE POLICY cf_ins ON public.company_financials FOR INSERT TO authenticated WITH CHECK (private.role_in('{admin,editor}'::user_role[]) AND origin = 'manual');
CREATE POLICY cf_upd ON public.company_financials FOR UPDATE TO authenticated USING (private.role_in('{admin,editor}'::user_role[]));
CREATE TRIGGER company_financials_updated BEFORE UPDATE ON public.company_financials FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER company_financials_audit AFTER INSERT OR UPDATE OR DELETE ON public.company_financials FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

-- USD handling: USD reports copy the reported value, never reconverted.
CREATE OR REPLACE FUNCTION public.tg_company_financials_usd() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.currency_reported = 'USD' AND NEW.revenue_reported IS NOT NULL THEN
    NEW.revenue_usd := NEW.revenue_reported; NEW.fx_method := 'not_needed'; NEW.fx_rate := NULL;
  END IF;
  IF NEW.currency_reported IS DISTINCT FROM 'USD' AND NEW.revenue_usd IS NOT NULL AND (NEW.fx_rate IS NULL OR NEW.fx_source IS NULL OR NEW.fx_method IS NULL) THEN
    RAISE EXCEPTION 'fx_details_required: a USD value for a non-USD report needs fx_method, fx_rate and fx_source';
  END IF;
  IF NEW.review_status = 'approved' AND NEW.source_quality IN ('D','E') THEN
    RAISE EXCEPTION 'quality_not_eligible: D/E sources cannot be approved';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER company_financials_usd BEFORE INSERT OR UPDATE ON public.company_financials FOR EACH ROW EXECUTE FUNCTION public.tg_company_financials_usd();

CREATE TABLE public.ranking_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  ranking_type text NOT NULL CHECK (ranking_type IN ('global_revenue')),
  period_label text NOT NULL,
  score_or_value numeric NOT NULL,
  rank int NOT NULL CHECK (rank > 0),
  previous_rank int,
  rank_change int,
  is_new boolean NOT NULL DEFAULT false,
  methodology_version_id uuid NOT NULL REFERENCES public.methodology_versions(id),
  publication_id uuid NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  calculated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz NOT NULL DEFAULT now(),
  published_by uuid,
  UNIQUE (publication_id, company_id)
);
GRANT SELECT ON public.ranking_snapshots TO anon;
GRANT SELECT, INSERT ON public.ranking_snapshots TO authenticated;
GRANT ALL ON public.ranking_snapshots TO service_role;
ALTER TABLE public.ranking_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY rs_public ON public.ranking_snapshots FOR SELECT USING (EXISTS (SELECT 1 FROM public.companies c WHERE c.id = company_id AND c.is_public));
CREATE POLICY rs_staff ON public.ranking_snapshots FOR SELECT TO authenticated USING (private.role_in('{admin,editor,reviewer}'::user_role[]));
CREATE POLICY rs_ins ON public.ranking_snapshots FOR INSERT TO authenticated WITH CHECK (private.role_in('{admin,editor}'::user_role[]));
CREATE TRIGGER ranking_snapshots_append_only BEFORE UPDATE OR DELETE ON public.ranking_snapshots FOR EACH ROW EXECUTE FUNCTION public.tg_append_only();

CREATE TABLE public.correction_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  field text NOT NULL CHECK (length(field) BETWEEN 1 AND 200),
  old_value text CHECK (length(old_value) <= 2000),
  proposed_value text NOT NULL CHECK (length(proposed_value) BETWEEN 1 AND 2000),
  evidence_url text CHECK (evidence_url IS NULL OR (evidence_url ~ '^https?://' AND length(evidence_url) <= 2000)),
  requester_name text NOT NULL CHECK (length(requester_name) BETWEEN 1 AND 200),
  requester_email text NOT NULL CHECK (requester_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length(requester_email) <= 320),
  request_date timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decision_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.correction_requests TO authenticated;
GRANT ALL ON public.correction_requests TO service_role;
ALTER TABLE public.correction_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY cr_read ON public.correction_requests FOR SELECT TO authenticated USING (private.role_in('{admin,editor}'::user_role[]));
CREATE POLICY cr_upd ON public.correction_requests FOR UPDATE TO authenticated USING (private.role_in('{admin,editor}'::user_role[]));
CREATE TRIGGER correction_requests_updated BEFORE UPDATE ON public.correction_requests FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
CREATE TRIGGER correction_requests_audit AFTER INSERT OR UPDATE ON public.correction_requests FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

CREATE TABLE public.company_official_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('youtube','instagram','facebook','tiktok','linkedin','website')),
  handle_or_url text NOT NULL CHECK (length(handle_or_url) BETWEEN 1 AND 500),
  verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified','verified','rejected')),
  verified_by uuid,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, platform, handle_or_url)
);
CREATE TABLE public.social_metrics_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.company_official_accounts(id) ON DELETE RESTRICT,
  followers bigint CHECK (followers >= 0), subscribers bigint CHECK (subscribers >= 0), total_views bigint CHECK (total_views >= 0),
  captured_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL, collection_method text NOT NULL DEFAULT 'manual' CHECK (collection_method IN ('manual','api')),
  created_by uuid DEFAULT auth.uid()
);
CREATE TABLE public.search_interest_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  query text NOT NULL, region text NOT NULL DEFAULT 'worldwide', raw_index numeric CHECK (raw_index >= 0),
  period text NOT NULL, captured_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL, collection_method text NOT NULL DEFAULT 'manual' CHECK (collection_method IN ('manual','api')),
  created_by uuid DEFAULT auth.uid()
);
CREATE TABLE public.digital_metrics_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  period_start date NOT NULL, period_end date NOT NULL CHECK (period_end >= period_start),
  visits bigint CHECK (visits >= 0), captured_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL, collection_method text NOT NULL DEFAULT 'manual' CHECK (collection_method IN ('manual','api')),
  created_by uuid DEFAULT auth.uid()
);
CREATE TABLE public.sec_sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  cik text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL CHECK (status IN ('running','completed','needs_review','failed','skipped')),
  rows_new int NOT NULL DEFAULT 0,
  rows_needs_review int NOT NULL DEFAULT 0,
  message text
);
GRANT SELECT, INSERT, UPDATE ON public.company_official_accounts TO authenticated;
GRANT SELECT, INSERT ON public.social_metrics_snapshots, public.search_interest_snapshots, public.digital_metrics_snapshots TO authenticated;
GRANT SELECT ON public.sec_sync_runs TO authenticated;
GRANT ALL ON public.company_official_accounts, public.social_metrics_snapshots, public.search_interest_snapshots, public.digital_metrics_snapshots, public.sec_sync_runs TO service_role;
ALTER TABLE public.company_official_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_metrics_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_interest_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.digital_metrics_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sec_sync_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY coa_read ON public.company_official_accounts FOR SELECT TO authenticated USING (private.role_in('{admin,editor,reviewer}'::user_role[]));
CREATE POLICY coa_ins ON public.company_official_accounts FOR INSERT TO authenticated WITH CHECK (private.role_in('{admin,editor}'::user_role[]));
CREATE POLICY coa_upd ON public.company_official_accounts FOR UPDATE TO authenticated USING (private.role_in('{admin,editor}'::user_role[]));
CREATE POLICY sms_read ON public.social_metrics_snapshots FOR SELECT TO authenticated USING (private.role_in('{admin,editor,reviewer}'::user_role[]));
CREATE POLICY sms_ins ON public.social_metrics_snapshots FOR INSERT TO authenticated WITH CHECK (private.role_in('{admin,editor}'::user_role[]));
CREATE POLICY sis_read ON public.search_interest_snapshots FOR SELECT TO authenticated USING (private.role_in('{admin,editor,reviewer}'::user_role[]));
CREATE POLICY sis_ins ON public.search_interest_snapshots FOR INSERT TO authenticated WITH CHECK (private.role_in('{admin,editor}'::user_role[]));
CREATE POLICY dms_read ON public.digital_metrics_snapshots FOR SELECT TO authenticated USING (private.role_in('{admin,editor,reviewer}'::user_role[]));
CREATE POLICY dms_ins ON public.digital_metrics_snapshots FOR INSERT TO authenticated WITH CHECK (private.role_in('{admin,editor}'::user_role[]));
CREATE POLICY ssr_read ON public.sec_sync_runs FOR SELECT TO authenticated USING (private.role_in('{admin,editor,reviewer}'::user_role[]));
CREATE TRIGGER sms_append BEFORE UPDATE OR DELETE ON public.social_metrics_snapshots FOR EACH ROW EXECUTE FUNCTION public.tg_append_only();
CREATE TRIGGER sis_append BEFORE UPDATE OR DELETE ON public.search_interest_snapshots FOR EACH ROW EXECUTE FUNCTION public.tg_append_only();
CREATE TRIGGER dms_append BEFORE UPDATE OR DELETE ON public.digital_metrics_snapshots FOR EACH ROW EXECUTE FUNCTION public.tg_append_only();
CREATE TRIGGER coa_audit AFTER INSERT OR UPDATE OR DELETE ON public.company_official_accounts FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

-- Deterministic preview: eligibility, growth, rank. Invoker: RLS decides who sees rows.
CREATE OR REPLACE VIEW public.global_revenue_preview WITH (security_invoker = true) AS
WITH cur AS (SELECT * FROM public.company_financials WHERE is_current),
g AS (
  SELECT f.*, c.slug AS company_slug, c.legal_name, c.trade_name, c.is_public, c.sec_cik,
    p.revenue_reported AS prev_revenue_reported, p.fiscal_year AS prev_fiscal_year,
    CASE WHEN p.id IS NULL OR p.review_status <> 'approved' OR p.revenue_reported IS NULL OR f.revenue_reported IS NULL THEN 'unavailable'
         WHEN p.currency_reported IS DISTINCT FROM f.currency_reported OR p.reporting_basis <> f.reporting_basis OR p.revenue_reported = 0 THEN 'non_comparable'
         ELSE 'comparable' END AS growth_status,
    CASE WHEN p.id IS NOT NULL AND p.review_status = 'approved' AND p.revenue_reported > 0 AND f.revenue_reported IS NOT NULL
          AND p.currency_reported IS NOT DISTINCT FROM f.currency_reported AND p.reporting_basis = f.reporting_basis
         THEN round((f.revenue_reported - p.revenue_reported) / p.revenue_reported * 100, 1) END AS growth_pct,
    CASE f.source_quality WHEN 'A' THEN 'verified' WHEN 'B' THEN 'officially_reported' WHEN 'C' THEN 'industry_reported' ELSE 'not_eligible' END AS data_status,
    array_remove(ARRAY[
      CASE WHEN f.source_quality IN ('D','E') THEN 'source_quality_d_e' END,
      CASE WHEN f.review_status <> 'approved' THEN 'review_' || f.review_status END,
      CASE WHEN f.revenue_reported IS NULL OR f.revenue_reported <= 0 THEN 'no_revenue' END,
      CASE WHEN f.revenue_usd IS NULL THEN 'no_usd_value' END,
      CASE WHEN f.source_id IS NULL AND f.source_url IS NULL THEN 'no_source' END,
      CASE WHEN NOT c.is_public THEN 'company_not_public' END
    ], NULL) AS ineligible_reasons
  FROM cur f JOIN public.companies c ON c.id = f.company_id
  LEFT JOIN cur p ON p.company_id = f.company_id AND p.fiscal_year = f.fiscal_year - 1
)
SELECT g.*, cardinality(g.ineligible_reasons) = 0 AS eligible,
  CASE WHEN cardinality(g.ineligible_reasons) = 0 THEN rank() OVER (PARTITION BY g.fiscal_year, cardinality(g.ineligible_reasons) = 0 ORDER BY g.revenue_usd DESC) END AS preview_rank
FROM g;
GRANT SELECT ON public.global_revenue_preview TO authenticated;

-- Publish: editor/admin only; ranks come from data; previous rank from last publication; snapshots are permanent.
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
  INSERT INTO editorial_activity_log (actor_id, action, table_name, row_id, details)
    VALUES (auth.uid(), 'GLOBAL_REVENUE_PUBLISHED', 'ranking_snapshots', pub::text, jsonb_build_object('fiscal_year', p_fiscal_year, 'companies', n));
  RETURN pub;
END $$;
REVOKE ALL ON FUNCTION public.publish_global_revenue(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_global_revenue(int) TO authenticated;

-- Public: latest publication per fiscal year, public companies only.
CREATE OR REPLACE VIEW public.public_global_revenue WITH (security_invoker = true) AS
SELECT s.period_label, (s.details->>'fiscal_year')::int AS fiscal_year, s.rank, s.previous_rank, s.rank_change, s.is_new,
  s.score_or_value AS revenue_usd, s.details, s.published_at, c.slug AS company_slug, c.legal_name, c.trade_name, m.version AS methodology_version
FROM public.ranking_snapshots s
JOIN public.companies c ON c.id = s.company_id AND c.is_public
JOIN public.methodology_versions m ON m.id = s.methodology_version_id
WHERE s.ranking_type = 'global_revenue'
  AND s.publication_id = (SELECT s2.publication_id FROM public.ranking_snapshots s2 WHERE s2.ranking_type = 'global_revenue' AND s2.period_label = s.period_label ORDER BY s2.published_at DESC LIMIT 1);
GRANT SELECT ON public.public_global_revenue TO anon, authenticated;
