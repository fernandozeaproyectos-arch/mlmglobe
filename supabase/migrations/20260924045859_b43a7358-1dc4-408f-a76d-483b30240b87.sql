-- =====================================================================
-- 0006 METRICS & RANKINGS (+ person publication guard, market/affiliation sources)
-- Principle: scores are reproducible from structured rows; commercial data never enters.
-- =====================================================================

CREATE TYPE public.ranking_state AS ENUM ('draft','in_review','published','archived');

-- Commercial / internal signals that must never become ranking metrics (guard 8).
CREATE OR REPLACE FUNCTION public.is_commercial_metric_text(p text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT coalesce(p, '') ~* '(payment|paid|pago|sponsor|patrocin|partner|socio_comercial|advertis|publicidad|anuncio|commercial|comercial|page[ _-]?view|pageview|visitas|internal[ _-]?traffic|trafico|tráfico)'
$$;

CREATE TABLE public.metric_definitions (
  metric_key text PRIMARY KEY CHECK (metric_key ~ '^[a-z][a-z0-9_]{1,62}$'),
  label_en text NOT NULL CHECK (btrim(label_en) <> ''),
  label_es text NOT NULL CHECK (btrim(label_es) <> ''),
  description_en text NOT NULL,
  description_es text NOT NULL,
  unit text NOT NULL,
  favorable_direction text NOT NULL CHECK (favorable_direction IN ('higher','lower')),
  periodicity text NOT NULL CHECK (periodicity IN ('point_in_time','monthly','quarterly','annual')),
  normalization_method text NOT NULL CHECK (normalization_method IN ('none','min_max','z_score','percentile','log_min_max')),
  allowed_source_tiers public.source_tier[] NOT NULL
    CHECK (cardinality(allowed_source_tiers) > 0 AND NOT ('tier_e' = ANY(allowed_source_tiers))),
  active boolean NOT NULL DEFAULT true,
  methodology_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT metric_not_commercial CHECK (
    NOT public.is_commercial_metric_text(metric_key)
    AND NOT public.is_commercial_metric_text(label_en)
    AND NOT public.is_commercial_metric_text(label_es)
  )
);

-- One entity combination: company | country | company+country | person
CREATE OR REPLACE FUNCTION public.participant_kind(p_company uuid, p_country uuid, p_person uuid)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN p_person IS NOT NULL AND p_company IS NULL AND p_country IS NULL THEN 'person'
    WHEN p_person IS NULL AND p_company IS NOT NULL AND p_country IS NULL THEN 'company'
    WHEN p_person IS NULL AND p_company IS NULL AND p_country IS NOT NULL THEN 'country'
    WHEN p_person IS NULL AND p_company IS NOT NULL AND p_country IS NOT NULL THEN 'company_country'
    ELSE NULL END
$$;

CREATE TABLE public.metric_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  metric_key text NOT NULL REFERENCES public.metric_definitions(metric_key) ON DELETE RESTRICT,
  company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT,
  country_id uuid REFERENCES public.countries(id) ON DELETE RESTRICT,
  person_id uuid REFERENCES public.people(id) ON DELETE RESTRICT,
  value numeric NOT NULL,
  captured_at timestamptz NOT NULL,
  source_id uuid NOT NULL REFERENCES public.sources(id) ON DELETE RESTRICT,
  figure_basis public.figure_basis NOT NULL,
  methodology_version text NOT NULL CHECK (btrim(methodology_version) <> ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT metric_snapshots_entity CHECK (public.participant_kind(company_id, country_id, person_id) IS NOT NULL)
);
CREATE INDEX metric_snapshots_company_idx ON public.metric_snapshots (company_id) WHERE company_id IS NOT NULL;
CREATE INDEX metric_snapshots_country_idx ON public.metric_snapshots (country_id) WHERE country_id IS NOT NULL;
CREATE INDEX metric_snapshots_person_idx ON public.metric_snapshots (person_id) WHERE person_id IS NOT NULL;
CREATE INDEX metric_snapshots_metric_idx ON public.metric_snapshots (metric_key, captured_at DESC);
CREATE INDEX metric_snapshots_captured_idx ON public.metric_snapshots (captured_at);

CREATE OR REPLACE FUNCTION public.tg_metric_snapshots_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE m public.metric_definitions; s public.sources;
BEGIN
  SELECT * INTO m FROM public.metric_definitions WHERE metric_key = NEW.metric_key;
  IF NOT m.active THEN RAISE EXCEPTION 'metric % is inactive', NEW.metric_key; END IF;
  SELECT * INTO s FROM public.sources WHERE id = NEW.source_id;
  IF s.verification_status <> 'verified' THEN RAISE EXCEPTION 'metric snapshot source must be verified'; END IF;
  IF NOT (s.tier = ANY(m.allowed_source_tiers)) THEN
    RAISE EXCEPTION 'source tier % is not allowed for metric %', s.tier, NEW.metric_key;
  END IF;
  IF NEW.figure_basis = 'audited' AND s.tier <> 'tier_a' THEN
    RAISE EXCEPTION 'audited figures require a tier_a source';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER metric_snapshots_guard BEFORE INSERT OR UPDATE ON public.metric_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.tg_metric_snapshots_guard();

CREATE TABLE public.ranking_methodologies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug public.slug_text NOT NULL,
  version text NOT NULL CHECK (btrim(version) <> ''),
  name_en text NOT NULL,
  name_es text NOT NULL,
  description_en text NOT NULL,
  description_es text NOT NULL,
  score_method text NOT NULL DEFAULT 'weighted_sum' CHECK (score_method = 'weighted_sum'),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT ranking_methodologies_slug_version UNIQUE (slug, version)
);

CREATE TABLE public.ranking_editions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  methodology_id uuid NOT NULL REFERENCES public.ranking_methodologies(id) ON DELETE RESTRICT,
  slug public.slug_text NOT NULL UNIQUE,
  title_en text NOT NULL,
  title_es text NOT NULL,
  participant_kind text NOT NULL CHECK (participant_kind IN ('company','country','company_country','person')),
  cutoff_date date,
  state public.ranking_state NOT NULL DEFAULT 'draft',
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT ranking_editions_published_time CHECK (state NOT IN ('published','archived') OR published_at IS NOT NULL)
);
CREATE INDEX ranking_editions_state_idx ON public.ranking_editions (state, published_at);

CREATE TABLE public.ranking_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id uuid NOT NULL REFERENCES public.ranking_editions(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position > 0),
  company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT,
  country_id uuid REFERENCES public.countries(id) ON DELETE RESTRICT,
  person_id uuid REFERENCES public.people(id) ON DELETE RESTRICT,
  score numeric NOT NULL DEFAULT 0,     -- always derived: sum(ranking_entry_metrics.contribution)
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT ranking_entries_entity CHECK (public.participant_kind(company_id, country_id, person_id) IS NOT NULL),
  CONSTRAINT ranking_entries_position UNIQUE (edition_id, position),
  CONSTRAINT ranking_entries_edition_pair UNIQUE (id, edition_id)
);
CREATE UNIQUE INDEX ranking_entries_uniq_company ON public.ranking_entries (edition_id, company_id)
  WHERE company_id IS NOT NULL AND country_id IS NULL AND person_id IS NULL;
CREATE UNIQUE INDEX ranking_entries_uniq_country ON public.ranking_entries (edition_id, country_id)
  WHERE country_id IS NOT NULL AND company_id IS NULL AND person_id IS NULL;
CREATE UNIQUE INDEX ranking_entries_uniq_company_country ON public.ranking_entries (edition_id, company_id, country_id)
  WHERE company_id IS NOT NULL AND country_id IS NOT NULL AND person_id IS NULL;
CREATE UNIQUE INDEX ranking_entries_uniq_person ON public.ranking_entries (edition_id, person_id)
  WHERE person_id IS NOT NULL;
CREATE INDEX ranking_entries_company_idx ON public.ranking_entries (company_id) WHERE company_id IS NOT NULL;
CREATE INDEX ranking_entries_country_idx ON public.ranking_entries (country_id) WHERE country_id IS NOT NULL;
CREATE INDEX ranking_entries_person_idx ON public.ranking_entries (person_id) WHERE person_id IS NOT NULL;

CREATE TABLE public.ranking_entry_sources (
  entry_id uuid NOT NULL REFERENCES public.ranking_entries(id) ON DELETE CASCADE,
  source_id uuid NOT NULL REFERENCES public.sources(id) ON DELETE RESTRICT,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  PRIMARY KEY (entry_id, source_id)
);
CREATE INDEX ranking_entry_sources_source_idx ON public.ranking_entry_sources (source_id);

CREATE TABLE public.ranking_entry_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id uuid NOT NULL REFERENCES public.ranking_entries(id) ON DELETE CASCADE,
  metric_snapshot_id uuid NOT NULL REFERENCES public.metric_snapshots(id) ON DELETE RESTRICT,
  raw_value numeric NOT NULL,
  normalized_value numeric NOT NULL,
  weight numeric NOT NULL CHECK (weight >= 0),
  contribution numeric NOT NULL,
  calculation_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT ranking_entry_metrics_uniq UNIQUE (entry_id, metric_snapshot_id),
  CONSTRAINT ranking_entry_metrics_contribution CHECK (contribution = normalized_value * weight)
);
CREATE INDEX ranking_entry_metrics_snapshot_idx ON public.ranking_entry_metrics (metric_snapshot_id);

CREATE TABLE public.ranking_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id uuid NOT NULL REFERENCES public.ranking_editions(id) ON DELETE RESTRICT,
  entry_id uuid,
  internal_reason text NOT NULL CHECK (btrim(internal_reason) <> ''),   -- private
  public_note text,
  previous_snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT ranking_corrections_entry_fk FOREIGN KEY (entry_id, edition_id)
    REFERENCES public.ranking_entries (id, edition_id) ON DELETE RESTRICT
);
CREATE TRIGGER ranking_corrections_append_only BEFORE UPDATE OR DELETE ON public.ranking_corrections
  FOR EACH ROW EXECUTE FUNCTION public.tg_append_only();

CREATE OR REPLACE FUNCTION public.ranking_edition_snapshot(p_edition_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT jsonb_build_object(
    'edition', (SELECT to_jsonb(e) FROM public.ranking_editions e WHERE e.id = p_edition_id),
    'entries', coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.position) FROM public.ranking_entries r WHERE r.edition_id = p_edition_id), '[]'),
    'metrics', coalesce((SELECT jsonb_agg(to_jsonb(m)) FROM public.ranking_entry_metrics m JOIN public.ranking_entries r ON r.id = m.entry_id WHERE r.edition_id = p_edition_id), '[]'),
    'sources', coalesce((SELECT jsonb_agg(to_jsonb(s)) FROM public.ranking_entry_sources s JOIN public.ranking_entries r ON r.id = s.entry_id WHERE r.edition_id = p_edition_id), '[]')
  )
$$;

CREATE OR REPLACE FUNCTION public.tg_ranking_corrections_before()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (SELECT state FROM public.ranking_editions WHERE id = NEW.edition_id) <> 'published' THEN
    RAISE EXCEPTION 'corrections apply only to published editions';
  END IF;
  NEW.previous_snapshot := public.ranking_edition_snapshot(NEW.edition_id);
  NEW.created_at := now();
  NEW.created_by := coalesce(auth.uid(), NEW.created_by);
  RETURN NEW;
END $$;
CREATE TRIGGER ranking_corrections_before BEFORE INSERT ON public.ranking_corrections
  FOR EACH ROW EXECUTE FUNCTION public.tg_ranking_corrections_before();

-- Editable = not yet published, or published with a correction recorded in this transaction.
CREATE OR REPLACE FUNCTION public.ranking_edition_editable(p_edition_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.ranking_editions e WHERE e.id = p_edition_id AND (
    e.state IN ('draft','in_review')
    OR (e.state = 'published' AND EXISTS (
      SELECT 1 FROM public.ranking_corrections c WHERE c.edition_id = e.id AND c.created_at = now()))
  ))
$$;

CREATE OR REPLACE FUNCTION public.tg_ranking_entries_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE k text; eid uuid := coalesce(NEW.edition_id, OLD.edition_id);
BEGIN
  IF NOT public.ranking_edition_editable(eid)
     OR (TG_OP = 'UPDATE' AND NEW.edition_id <> OLD.edition_id) THEN
    RAISE EXCEPTION 'ranking edition is locked; record a ranking_correction first';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  SELECT participant_kind INTO k FROM public.ranking_editions WHERE id = NEW.edition_id;
  IF public.participant_kind(NEW.company_id, NEW.country_id, NEW.person_id) <> k THEN
    RAISE EXCEPTION 'entry participant does not match edition participant_kind %', k;
  END IF;
  -- score is derived, never typed in
  NEW.score := coalesce((SELECT sum(contribution) FROM public.ranking_entry_metrics WHERE entry_id = NEW.id), 0);
  RETURN NEW;
END $$;
CREATE TRIGGER ranking_entries_guard BEFORE INSERT OR UPDATE OR DELETE ON public.ranking_entries
  FOR EACH ROW EXECUTE FUNCTION public.tg_ranking_entries_guard();

CREATE OR REPLACE FUNCTION public.tg_ranking_entry_children_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE r public.ranking_entries; sn public.metric_snapshots; s public.sources; cutoff date;
BEGIN
  SELECT * INTO r FROM public.ranking_entries WHERE id = coalesce(NEW.entry_id, OLD.entry_id);
  IF NOT public.ranking_edition_editable(r.edition_id) THEN
    RAISE EXCEPTION 'ranking edition is locked; record a ranking_correction first';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF TG_TABLE_NAME = 'ranking_entry_sources' THEN
    SELECT * INTO s FROM public.sources WHERE id = NEW.source_id;
    IF s.tier = 'tier_e' OR s.verification_status = 'rejected' THEN
      RAISE EXCEPTION 'ranking entries cannot cite tier_e or rejected sources';
    END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO sn FROM public.metric_snapshots WHERE id = NEW.metric_snapshot_id;
  IF sn.company_id IS DISTINCT FROM r.company_id OR sn.country_id IS DISTINCT FROM r.country_id
     OR sn.person_id IS DISTINCT FROM r.person_id THEN
    RAISE EXCEPTION 'metric snapshot entity does not match the ranking entry participant';
  END IF;
  IF NEW.raw_value <> sn.value THEN
    RAISE EXCEPTION 'raw_value must equal the metric snapshot value (%)', sn.value;
  END IF;
  SELECT cutoff_date INTO cutoff FROM public.ranking_editions WHERE id = r.edition_id;
  IF cutoff IS NOT NULL AND sn.captured_at::date > cutoff THEN
    RAISE EXCEPTION 'metric snapshot captured after the edition cutoff date';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ranking_entry_sources_guard BEFORE INSERT OR UPDATE OR DELETE ON public.ranking_entry_sources
  FOR EACH ROW EXECUTE FUNCTION public.tg_ranking_entry_children_guard();
CREATE TRIGGER ranking_entry_metrics_guard BEFORE INSERT OR UPDATE OR DELETE ON public.ranking_entry_metrics
  FOR EACH ROW EXECUTE FUNCTION public.tg_ranking_entry_children_guard();

-- Keep entry score = sum(contribution)
CREATE OR REPLACE FUNCTION public.tg_ranking_entry_metrics_rescore()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  UPDATE public.ranking_entries SET score = score WHERE id IN (NEW.entry_id, OLD.entry_id);
  RETURN NULL;
END $$;
CREATE TRIGGER ranking_entry_metrics_rescore AFTER INSERT OR UPDATE OR DELETE ON public.ranking_entry_metrics
  FOR EACH ROW EXECUTE FUNCTION public.tg_ranking_entry_metrics_rescore();

CREATE OR REPLACE FUNCTION public.ranking_edition_blockers(p_edition_id uuid)
RETURNS text[] LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE e public.ranking_editions; b text[] := '{}';
BEGIN
  SELECT * INTO e FROM public.ranking_editions WHERE id = p_edition_id;
  IF e.methodology_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.ranking_methodologies WHERE id = e.methodology_id) THEN b := b || 'methodology_missing'; END IF;
  IF e.cutoff_date IS NULL THEN b := b || 'cutoff_date_missing'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.ranking_entries WHERE edition_id = p_edition_id) THEN b := b || 'no_entries'; END IF;
  IF EXISTS (SELECT 1 FROM public.ranking_entries r WHERE r.edition_id = p_edition_id
             AND NOT EXISTS (SELECT 1 FROM public.ranking_entry_sources s JOIN public.sources so ON so.id = s.source_id
                             WHERE s.entry_id = r.id AND so.verification_status = 'verified')) THEN
    b := b || 'entry_without_verified_source'; END IF;
  IF EXISTS (SELECT 1 FROM public.ranking_entries r WHERE r.edition_id = p_edition_id
             AND NOT EXISTS (SELECT 1 FROM public.ranking_entry_metrics m WHERE m.entry_id = r.id)) THEN
    b := b || 'entry_without_metrics'; END IF;
  IF EXISTS (SELECT 1 FROM public.ranking_entries r WHERE r.edition_id = p_edition_id
             AND r.score <> coalesce((SELECT sum(m.contribution) FROM public.ranking_entry_metrics m WHERE m.entry_id = r.id), 0)) THEN
    b := b || 'score_not_reproducible'; END IF;
  IF EXISTS (SELECT 1 FROM public.ranking_entry_metrics m JOIN public.ranking_entries r ON r.id = m.entry_id
             JOIN public.metric_snapshots sn ON sn.id = m.metric_snapshot_id
             WHERE r.edition_id = p_edition_id AND (sn.captured_at::date > e.cutoff_date OR m.raw_value <> sn.value
                   OR m.contribution <> m.normalized_value * m.weight)) THEN
    b := b || 'metric_rows_inconsistent'; END IF;
  RETURN b;
END $$;

CREATE OR REPLACE FUNCTION public.tg_ranking_editions_before()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'draft' THEN RAISE EXCEPTION 'ranking editions start in draft'; END IF;
    NEW.published_at := NULL;
    RETURN NEW;
  END IF;
  IF NEW.state <> OLD.state AND NOT (
       (OLD.state = 'draft' AND NEW.state = 'in_review')
    OR (OLD.state = 'in_review' AND NEW.state IN ('draft','published'))
    OR (OLD.state = 'published' AND NEW.state = 'archived')) THEN
    RAISE EXCEPTION 'ranking transition % -> % is not allowed', OLD.state, NEW.state;
  END IF;
  IF OLD.published_at IS NOT NULL AND NEW.published_at IS DISTINCT FROM OLD.published_at THEN
    RAISE EXCEPTION 'published_at is immutable after first publication';
  END IF;
  IF NEW.state = 'published' AND OLD.state <> 'published' THEN
    NEW.published_at := coalesce(OLD.published_at, now());
  END IF;
  IF OLD.state IN ('published','archived') AND (NEW.methodology_id <> OLD.methodology_id
      OR NEW.cutoff_date IS DISTINCT FROM OLD.cutoff_date OR NEW.participant_kind <> OLD.participant_kind)
      AND NOT public.ranking_edition_editable(OLD.id) THEN
    RAISE EXCEPTION 'ranking edition is locked; record a ranking_correction first';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ranking_editions_before BEFORE INSERT OR UPDATE ON public.ranking_editions
  FOR EACH ROW EXECUTE FUNCTION public.tg_ranking_editions_before();

CREATE OR REPLACE FUNCTION public.tg_ranking_editions_after()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE b text[];
BEGIN
  IF NEW.state = 'published' THEN
    b := public.ranking_edition_blockers(NEW.id);
    IF array_length(b, 1) > 0 THEN RAISE EXCEPTION 'ranking edition cannot be published: %', b; END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER ranking_editions_after AFTER UPDATE ON public.ranking_editions
  FOR EACH ROW EXECUTE FUNCTION public.tg_ranking_editions_after();

-- ---------- Guard 10: person publication ----------
CREATE OR REPLACE FUNCTION public.person_public_eligible(p_person_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT EXISTS (
      SELECT 1 FROM public.article_people ap JOIN public.articles a ON a.id = ap.article_id
      WHERE ap.person_id = p_person_id AND a.nature = 'editorial' AND a.state IN ('published','corrected'))
    OR EXISTS (
      SELECT 1 FROM public.ranking_entries r JOIN public.ranking_editions e ON e.id = r.edition_id
      WHERE r.person_id = p_person_id AND e.state = 'published')
$$;

CREATE OR REPLACE FUNCTION public.tg_people_publication_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.is_public AND (TG_OP = 'INSERT' OR NOT OLD.is_public) AND NOT public.person_public_eligible(NEW.id) THEN
    RAISE EXCEPTION 'a person becomes public only with a published editorial article or a published ranking entry';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER people_publication_guard BEFORE INSERT OR UPDATE ON public.people
  FOR EACH ROW EXECUTE FUNCTION public.tg_people_publication_guard();
CREATE INDEX people_public_idx ON public.people (is_public) WHERE is_public;
CREATE INDEX article_people_article_idx ON public.article_people (article_id);

-- ---------- Guard 9: markets & affiliations need usable sources ----------
CREATE OR REPLACE FUNCTION public.tg_requires_usable_source()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE s public.sources;
BEGIN
  SELECT * INTO s FROM public.sources WHERE id = NEW.source_id;
  IF s.tier = 'tier_e' OR s.verification_status = 'rejected' THEN
    RAISE EXCEPTION '% requires a source that is not tier_e or rejected', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER company_people_source BEFORE INSERT OR UPDATE ON public.company_people
  FOR EACH ROW EXECUTE FUNCTION public.tg_requires_usable_source();
CREATE TRIGGER company_markets_source BEFORE INSERT OR UPDATE ON public.company_markets
  FOR EACH ROW EXECUTE FUNCTION public.tg_requires_usable_source();

-- ---------- Guard 11 refinement: only the transition to public is checked ----------
DROP TRIGGER companies_publication_guard ON public.companies;
CREATE TRIGGER companies_publication_guard BEFORE UPDATE ON public.companies
  FOR EACH ROW WHEN (NEW.is_public AND NOT OLD.is_public) EXECUTE FUNCTION public.tg_companies_publication_guard();
CREATE INDEX companies_public_idx ON public.companies (is_public) WHERE is_public;

-- ---------- audit, activity, grants, RLS ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['metric_definitions','metric_snapshots','ranking_methodologies','ranking_editions',
    'ranking_entries','ranking_entry_sources','ranking_entry_metrics'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tg_audit()', t || '_audit', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['metric_definitions','metric_snapshots','ranking_methodologies','ranking_editions',
    'ranking_entries','ranking_entry_sources','ranking_entry_metrics','ranking_corrections'] LOOP
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tg_log_activity()', t || '_activity', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;