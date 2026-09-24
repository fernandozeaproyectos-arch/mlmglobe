-- =====================================================================
-- 0003 COMPANIES, DOMAINS, FACT CATALOGUE, SOURCES, FACT EVIDENCE
-- =====================================================================

-- ---------- companies ----------
CREATE TABLE public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name text NOT NULL CHECK (btrim(legal_name) <> ''),
  trade_name text,
  slug public.slug_text NOT NULL UNIQUE,
  origin_country_id uuid REFERENCES public.countries(id) ON DELETE RESTRICT,
  founded_year integer CHECK (founded_year IS NULL OR founded_year BETWEEN 1800 AND 2100),
  category text,
  status public.company_status NOT NULL DEFAULT 'active',
  parent_company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT,
  is_public boolean NOT NULL DEFAULT false,
  last_reviewed_at timestamptz,
  last_reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT companies_not_own_parent CHECK (parent_company_id IS NULL OR parent_company_id <> id),
  CONSTRAINT companies_review_pair CHECK ((last_reviewed_at IS NULL) = (last_reviewed_by IS NULL))
);
CREATE INDEX companies_parent_idx ON public.companies (parent_company_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.companies TO authenticated;
GRANT ALL ON public.companies TO service_role;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER companies_audit BEFORE INSERT OR UPDATE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

-- Company plus all ancestors (cycle-safe).
CREATE OR REPLACE FUNCTION public.company_lineage(p_company_id uuid)
RETURNS TABLE (company_id uuid, depth integer)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH RECURSIVE chain(id, parent, depth, path) AS (
    SELECT c.id, c.parent_company_id, 0, ARRAY[c.id] FROM public.companies c WHERE c.id = p_company_id
    UNION ALL
    SELECT p.id, p.parent_company_id, chain.depth + 1, chain.path || p.id
    FROM chain JOIN public.companies p ON p.id = chain.parent
    WHERE NOT p.id = ANY(chain.path) AND chain.depth < 50
  )
  SELECT id, depth FROM chain
$$;

CREATE OR REPLACE FUNCTION public.tg_companies_no_cycle()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.parent_company_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.company_lineage(NEW.parent_company_id) l WHERE l.company_id = NEW.id
  ) THEN
    RAISE EXCEPTION 'parent_company_id would create an ownership cycle';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER companies_no_cycle BEFORE INSERT OR UPDATE OF parent_company_id ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.tg_companies_no_cycle();

-- ---------- company_domains ----------
CREATE TABLE public.company_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  normalized_domain text NOT NULL UNIQUE,
  domain_type public.domain_type NOT NULL,
  status public.domain_status NOT NULL DEFAULT 'unverified',
  evidence_url text CHECK (evidence_url IS NULL OR public.is_http_url(evidence_url)),
  verified_at timestamptz,
  verified_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT company_domains_hostname CHECK (public.is_valid_hostname(normalized_domain)),
  CONSTRAINT company_domains_normalized CHECK (normalized_domain = public.normalize_hostname(normalized_domain)),
  CONSTRAINT company_domains_verification CHECK (
    (status = 'verified') = (verified_at IS NOT NULL AND verified_by IS NOT NULL)
    AND (status = 'verified' OR (verified_at IS NULL AND verified_by IS NULL))
  )
);
CREATE INDEX company_domains_company_idx ON public.company_domains (company_id) WHERE status = 'verified';
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_domains TO authenticated;
GRANT ALL ON public.company_domains TO service_role;
ALTER TABLE public.company_domains ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.tg_company_domains_normalize()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.normalized_domain := public.normalize_hostname(NEW.normalized_domain);
  RETURN NEW;
END $$;
CREATE TRIGGER company_domains_normalize BEFORE INSERT OR UPDATE OF normalized_domain ON public.company_domains
  FOR EACH ROW EXECUTE FUNCTION public.tg_company_domains_normalize();
CREATE TRIGGER company_domains_audit BEFORE INSERT OR UPDATE ON public.company_domains
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

-- Hostname is (a subdomain of) a verified domain of the company or an ancestor company.
CREATE OR REPLACE FUNCTION public.is_official_hostname(p_company_id uuid, p_hostname text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT p_company_id IS NOT NULL AND p_hostname IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.company_lineage(p_company_id) l
    JOIN public.company_domains d ON d.company_id = l.company_id AND d.status = 'verified'
    WHERE public.normalize_hostname(p_hostname) = d.normalized_domain
       OR public.normalize_hostname(p_hostname) LIKE '%.' || d.normalized_domain
  )
$$;

-- ---------- company_fact_fields ----------
CREATE TABLE public.company_fact_fields (
  key text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{1,62}$'),
  label_en text NOT NULL,
  label_es text NOT NULL,
  value_type public.company_fact_value_type NOT NULL,
  storage public.company_fact_storage NOT NULL DEFAULT 'dynamic',
  evidence_policy public.evidence_policy NOT NULL,
  required_for_publication boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  -- Exactly the seven known keys are core columns; everything else is dynamic. is_public is never a fact.
  CONSTRAINT company_fact_fields_storage CHECK (
    (storage = 'core_column') = (key IN ('legal_name','status','origin_country','trade_name','founded_year','category','parent_company'))
  ),
  CONSTRAINT company_fact_fields_not_is_public CHECK (key <> 'is_public')
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_fact_fields TO authenticated;
GRANT ALL ON public.company_fact_fields TO service_role;
ALTER TABLE public.company_fact_fields ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER company_fact_fields_audit BEFORE INSERT OR UPDATE ON public.company_fact_fields
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

CREATE OR REPLACE FUNCTION public.tg_company_fact_fields_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.key <> OLD.key OR NEW.storage <> OLD.storage OR NEW.value_type <> OLD.value_type) THEN
    RAISE EXCEPTION 'key, storage and value_type of a fact field are immutable';
  END IF;
  IF TG_OP = 'DELETE' AND OLD.storage = 'core_column' THEN
    RAISE EXCEPTION 'core fact fields cannot be deleted';
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
CREATE TRIGGER company_fact_fields_guard BEFORE UPDATE OR DELETE ON public.company_fact_fields
  FOR EACH ROW EXECUTE FUNCTION public.tg_company_fact_fields_guard();

INSERT INTO public.company_fact_fields (key, label_en, label_es, value_type, storage, evidence_policy, required_for_publication, display_order) VALUES
  ('legal_name',     'Legal name',     'Razón social',       'text',    'core_column', 'official_or_authoritative', true,  10),
  ('status',         'Status',         'Estado',             'text',    'core_column', 'official_or_authoritative', false, 20),
  ('origin_country', 'Origin country', 'País de origen',     'country', 'core_column', 'official_or_authoritative', false, 30),
  ('trade_name',     'Trade name',     'Nombre comercial',   'text',    'core_column', 'official_company',          false, 40),
  ('founded_year',   'Founded',        'Año de fundación',   'integer', 'core_column', 'official_or_authoritative', false, 50),
  ('category',       'Category',       'Categoría',          'text',    'core_column', 'official_company',          false, 60),
  ('parent_company', 'Parent company', 'Empresa matriz',     'company', 'core_column', 'official_or_authoritative', false, 70);

-- ---------- sources ----------
CREATE TABLE public.sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT,
  url text NOT NULL UNIQUE,
  normalized_hostname text NOT NULL,
  publication_name text NOT NULL CHECK (btrim(publication_name) <> ''),
  source_title text,
  source_type public.source_type NOT NULL,
  tier public.source_tier NOT NULL,
  published_date date,
  retrieved_date date NOT NULL DEFAULT current_date,
  source_language text NOT NULL CHECK (public.is_valid_bcp47(source_language)),
  verification_status public.source_verification_status NOT NULL DEFAULT 'unverified',
  verified_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  verified_at timestamptz,
  archive_url text CHECK (archive_url IS NULL OR public.is_http_url(archive_url)),
  internal_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT sources_url_http CHECK (public.is_http_url(url)),
  CONSTRAINT sources_hostname_valid CHECK (public.is_valid_hostname(normalized_hostname)),
  CONSTRAINT sources_verification CHECK (
    (verification_status = 'verified' AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
    OR (verification_status <> 'verified' AND verified_by IS NULL AND verified_at IS NULL)
  ),
  CONSTRAINT sources_title_required CHECK (
    source_type NOT IN ('media','press_release_service') OR (source_title IS NOT NULL AND btrim(source_title) <> '')
  ),
  CONSTRAINT sources_official_company CHECK (source_type NOT IN ('official_site','newsroom') OR company_id IS NOT NULL),
  CONSTRAINT sources_dates CHECK (published_date IS NULL OR published_date <= retrieved_date),
  CONSTRAINT sources_tier_by_type CHECK (
    CASE source_type
      WHEN 'regulator'          THEN tier = 'tier_a'
      WHEN 'court'              THEN tier = 'tier_a'
      WHEN 'securities_filing'  THEN tier = 'tier_a'
      WHEN 'business_registry'  THEN tier = 'tier_a'
      WHEN 'trademark_registry' THEN tier = 'tier_a'
      WHEN 'financial_report'   THEN tier IN ('tier_a','tier_b')
      WHEN 'official_site'      THEN tier = 'tier_b'
      WHEN 'newsroom'           THEN tier = 'tier_b'
      WHEN 'company_statement'  THEN tier = 'tier_b'
      WHEN 'association'        THEN tier = 'tier_c'
      WHEN 'self_regulatory'    THEN tier = 'tier_c'
      WHEN 'direct_interview'   THEN tier = 'tier_c'
      WHEN 'media'              THEN tier IN ('tier_c','tier_d','tier_e')
      WHEN 'press_release_service' THEN tier = 'tier_d'
      WHEN 'app_store'          THEN tier = 'tier_d'
      WHEN 'job_board'          THEN tier = 'tier_d'
      WHEN 'social_account'     THEN tier IN ('tier_d','tier_e')
      WHEN 'other'              THEN tier IN ('tier_d','tier_e')
      ELSE false
    END
  )
);
CREATE INDEX sources_company_idx ON public.sources (company_id);
CREATE INDEX sources_hostname_idx ON public.sources (normalized_hostname);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sources TO authenticated;
GRANT ALL ON public.sources TO service_role;
ALTER TABLE public.sources ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.tg_sources_normalize_validate()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.url := public.normalize_url(NEW.url);
  IF NEW.url IS NULL THEN RAISE EXCEPTION 'source url must be an http(s) URL'; END IF;
  NEW.normalized_hostname := public.normalize_hostname(NEW.url);
  IF NEW.source_type IN ('official_site','newsroom')
     AND NOT public.is_official_hostname(NEW.company_id, NEW.normalized_hostname) THEN
    RAISE EXCEPTION 'official_site/newsroom source hostname % is not a verified domain of the company or an ancestor company', NEW.normalized_hostname;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sources_normalize_validate BEFORE INSERT OR UPDATE ON public.sources
  FOR EACH ROW EXECUTE FUNCTION public.tg_sources_normalize_validate();
CREATE TRIGGER sources_audit BEFORE INSERT OR UPDATE ON public.sources
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

-- ---------- company_fact_values (dynamic fields, with history) ----------
CREATE TABLE public.company_fact_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  field_key text NOT NULL REFERENCES public.company_fact_fields(key) ON DELETE RESTRICT,
  value_jsonb jsonb NOT NULL,
  valid_from date,
  valid_to date,
  is_current boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT company_fact_values_dates CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from),
  CONSTRAINT company_fact_values_triplet UNIQUE (id, company_id, field_key)
);
CREATE UNIQUE INDEX company_fact_values_one_current ON public.company_fact_values (company_id, field_key) WHERE is_current;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_fact_values TO authenticated;
GRANT ALL ON public.company_fact_values TO service_role;
ALTER TABLE public.company_fact_values ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.fact_value_matches_type(p_value jsonb, p_type public.company_fact_value_type)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE t text := jsonb_typeof(p_value); s text;
BEGIN
  IF p_value IS NULL OR t = 'null' THEN RETURN false; END IF;
  IF t = 'string' THEN s := p_value #>> '{}'; END IF;
  CASE p_type
    WHEN 'text'    THEN RETURN t = 'string' AND btrim(s) <> '';
    WHEN 'integer' THEN RETURN t = 'number' AND (p_value::text)::numeric = trunc((p_value::text)::numeric);
    WHEN 'numeric' THEN RETURN t = 'number';
    WHEN 'boolean' THEN RETURN t = 'boolean';
    WHEN 'date'    THEN
      IF t <> 'string' OR s !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN false; END IF;
      BEGIN PERFORM s::date; RETURN true; EXCEPTION WHEN others THEN RETURN false; END;
    WHEN 'url'     THEN RETURN t = 'string' AND public.is_http_url(s);
    WHEN 'country' THEN RETURN t = 'string' AND EXISTS (SELECT 1 FROM public.countries WHERE iso_code = s);
    WHEN 'company' THEN
      IF t <> 'string' OR s !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
      RETURN EXISTS (SELECT 1 FROM public.companies WHERE id = s::uuid);
    WHEN 'json'    THEN RETURN true;
  END CASE;
  RETURN false;
END $$;

CREATE OR REPLACE FUNCTION public.tg_company_fact_values_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE f public.company_fact_fields;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- History is retained: a value is never overwritten; only closing it is allowed.
    IF NEW.company_id <> OLD.company_id OR NEW.field_key <> OLD.field_key OR NEW.value_jsonb <> OLD.value_jsonb
       OR NEW.valid_from IS DISTINCT FROM OLD.valid_from THEN
      RAISE EXCEPTION 'fact values are historical: insert a new value instead of editing one';
    END IF;
    IF NEW.is_current AND NOT OLD.is_current THEN
      RAISE EXCEPTION 'a closed fact value cannot be reopened; insert a new value';
    END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO f FROM public.company_fact_fields WHERE key = NEW.field_key;
  IF f.storage <> 'dynamic' THEN
    RAISE EXCEPTION 'field % is stored as a core column; company_fact_values only holds dynamic fields', NEW.field_key;
  END IF;
  IF NOT public.fact_value_matches_type(NEW.value_jsonb, f.value_type) THEN
    RAISE EXCEPTION 'value does not match type % for field %', f.value_type, NEW.field_key;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER company_fact_values_guard BEFORE INSERT OR UPDATE ON public.company_fact_values
  FOR EACH ROW EXECUTE FUNCTION public.tg_company_fact_values_guard();
CREATE TRIGGER company_fact_values_audit BEFORE INSERT OR UPDATE ON public.company_fact_values
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

-- ---------- Evidence policy ----------
CREATE OR REPLACE FUNCTION public.source_satisfies_policy(p_source_id uuid, p_company_id uuid, p_policy public.evidence_policy)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sources s
    WHERE s.id = p_source_id
      AND s.verification_status = 'verified'
      AND (
        -- official class: verified company site/newsroom of the company or an ancestor company
        (p_policy IN ('official_company','official_or_authoritative')
          AND s.source_type IN ('official_site','newsroom')
          AND s.company_id IN (SELECT company_id FROM public.company_lineage(p_company_id))
          AND public.is_official_hostname(s.company_id, s.normalized_hostname))
        OR
        -- authoritative external class (financial_report only when audited/filed = tier_a)
        (p_policy IN ('authoritative_external','official_or_authoritative')
          AND (s.source_type IN ('regulator','court','securities_filing','business_registry','trademark_registry')
               OR (s.source_type = 'financial_report' AND s.tier = 'tier_a')))
      )
  )
$$;

-- ---------- company_fact_sources ----------
CREATE TABLE public.company_fact_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  field_key text NOT NULL REFERENCES public.company_fact_fields(key) ON DELETE RESTRICT,
  fact_value_id uuid,
  source_id uuid NOT NULL REFERENCES public.sources(id) ON DELETE RESTRICT,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  -- fact value must belong to the same company and field
  CONSTRAINT company_fact_sources_value_fk FOREIGN KEY (fact_value_id, company_id, field_key)
    REFERENCES public.company_fact_values (id, company_id, field_key) ON DELETE CASCADE
);
CREATE UNIQUE INDEX company_fact_sources_core_uniq ON public.company_fact_sources (company_id, field_key, source_id) WHERE fact_value_id IS NULL;
CREATE UNIQUE INDEX company_fact_sources_dyn_uniq ON public.company_fact_sources (fact_value_id, source_id) WHERE fact_value_id IS NOT NULL;
CREATE INDEX company_fact_sources_source_idx ON public.company_fact_sources (source_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_fact_sources TO authenticated;
GRANT ALL ON public.company_fact_sources TO service_role;
ALTER TABLE public.company_fact_sources ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.tg_company_fact_sources_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE f public.company_fact_fields;
BEGIN
  SELECT * INTO f FROM public.company_fact_fields WHERE key = NEW.field_key;
  IF f.storage = 'core_column' AND NEW.fact_value_id IS NOT NULL THEN
    RAISE EXCEPTION 'core_column field % takes no fact_value_id', NEW.field_key;
  END IF;
  IF f.storage = 'dynamic' AND NEW.fact_value_id IS NULL THEN
    RAISE EXCEPTION 'dynamic field % requires fact_value_id', NEW.field_key;
  END IF;
  IF NOT public.source_satisfies_policy(NEW.source_id, NEW.company_id, f.evidence_policy) THEN
    RAISE EXCEPTION 'source does not satisfy evidence policy % for field %', f.evidence_policy, NEW.field_key;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER company_fact_sources_guard BEFORE INSERT OR UPDATE ON public.company_fact_sources
  FOR EACH ROW EXECUTE FUNCTION public.tg_company_fact_sources_guard();
CREATE TRIGGER company_fact_sources_audit BEFORE INSERT OR UPDATE ON public.company_fact_sources
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

-- ---------- Fact resolver (explicit CASE over known keys; never dynamic SQL) ----------
CREATE OR REPLACE FUNCTION public.company_fact_raw_value(p_company_id uuid, p_field_key text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE c public.companies; f public.company_fact_fields; v jsonb;
BEGIN
  SELECT * INTO f FROM public.company_fact_fields WHERE key = p_field_key AND active;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF f.storage = 'dynamic' THEN
    SELECT value_jsonb INTO v FROM public.company_fact_values
     WHERE company_id = p_company_id AND field_key = p_field_key AND is_current;
    RETURN v;
  END IF;
  SELECT * INTO c FROM public.companies WHERE id = p_company_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN CASE p_field_key
    WHEN 'legal_name'     THEN to_jsonb(c.legal_name)
    WHEN 'status'         THEN to_jsonb(c.status::text)
    WHEN 'origin_country' THEN (SELECT to_jsonb(iso_code) FROM public.countries WHERE id = c.origin_country_id)
    WHEN 'trade_name'     THEN to_jsonb(c.trade_name)
    WHEN 'founded_year'   THEN to_jsonb(c.founded_year)
    WHEN 'category'       THEN to_jsonb(c.category)
    WHEN 'parent_company' THEN to_jsonb(c.parent_company_id)
    ELSE NULL
  END;
END $$;

CREATE OR REPLACE FUNCTION public.company_fact_has_evidence(p_company_id uuid, p_field_key text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.company_fact_fields f
    JOIN public.company_fact_sources cfs ON cfs.company_id = p_company_id AND cfs.field_key = f.key
    LEFT JOIN public.company_fact_values v ON v.id = cfs.fact_value_id
    WHERE f.key = p_field_key AND f.active
      AND (f.storage = 'core_column' OR v.is_current)
      AND public.source_satisfies_policy(cfs.source_id, p_company_id, f.evidence_policy)
  )
$$;

-- Value only when evidence satisfying the field policy is attached; otherwise NULL (never unsourced).
CREATE OR REPLACE FUNCTION public.company_fact_evidenced_value(p_company_id uuid, p_field_key text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE WHEN public.company_fact_has_evidence(p_company_id, p_field_key)
              THEN public.company_fact_raw_value(p_company_id, p_field_key) END
$$;

-- Company publication guard: every active required field must have a value and compatible evidence.
CREATE OR REPLACE FUNCTION public.company_publication_blockers(p_company_id uuid)
RETURNS text[] LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(array_agg(f.key ORDER BY f.display_order), '{}')
  FROM public.company_fact_fields f
  WHERE f.active AND f.required_for_publication
    AND (public.company_fact_raw_value(p_company_id, f.key) IS NULL
         OR jsonb_typeof(public.company_fact_raw_value(p_company_id, f.key)) = 'null'
         OR NOT public.company_fact_has_evidence(p_company_id, f.key))
$$;

CREATE OR REPLACE FUNCTION public.tg_companies_publication_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE b text[];
BEGIN
  IF NEW.is_public THEN
    b := public.company_publication_blockers(NEW.id);
    IF array_length(b, 1) > 0 THEN
      RAISE EXCEPTION 'company cannot be public: missing evidenced required facts %', b;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER companies_publication_guard BEFORE UPDATE ON public.companies
  FOR EACH ROW WHEN (NEW.is_public) EXECUTE FUNCTION public.tg_companies_publication_guard();

CREATE OR REPLACE FUNCTION public.tg_companies_insert_not_public()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.is_public THEN RAISE EXCEPTION 'a new company cannot be public before evidence is attached'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER companies_insert_not_public BEFORE INSERT ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.tg_companies_insert_not_public();

-- ---------- Reviewer workflow: confirm official page + attach selected facts ----------
CREATE OR REPLACE FUNCTION public.review_confirm_official_source(
  p_company_id uuid,
  p_url text,
  p_publication_name text,
  p_source_language text,
  p_field_keys text[],
  p_root_supports_facts boolean DEFAULT false,
  p_source_title text DEFAULT NULL,
  p_note text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  canon text; host text; path text; src public.sources; k text;
  f public.company_fact_fields; vid uuid;
BEGIN
  IF NOT public.has_active_role(uid, ARRAY['admin','reviewer']::public.user_role[]) THEN
    RAISE EXCEPTION 'only an active reviewer may confirm official sources' USING ERRCODE = '42501';
  END IF;
  IF p_field_keys IS NULL OR cardinality(p_field_keys) = 0 THEN
    RAISE EXCEPTION 'select at least one company field explicitly';
  END IF;
  PERFORM 1 FROM public.companies WHERE id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'company not found'; END IF;

  canon := public.normalize_url(p_url);
  IF canon IS NULL THEN RAISE EXCEPTION 'url must be an exact http(s) page URL'; END IF;
  host := public.normalize_hostname(canon);
  IF NOT public.is_official_hostname(p_company_id, host) THEN
    RAISE EXCEPTION 'hostname % is not a verified domain of the company or an ancestor company', host;
  END IF;
  path := substring(canon FROM '^https?://[^/]+(/[^?]*)');
  IF coalesce(path, '/') = '/' AND position('?' IN canon) = 0 AND NOT p_root_supports_facts THEN
    RAISE EXCEPTION 'root URL requires explicit reviewer confirmation that it supports the selected facts';
  END IF;

  -- Create or reuse exactly one verified official_site source for this canonical URL.
  SELECT * INTO src FROM public.sources WHERE url = canon FOR UPDATE;
  IF FOUND THEN
    IF src.source_type <> 'official_site' THEN
      RAISE EXCEPTION 'existing source for this URL has type %, not official_site', src.source_type;
    END IF;
    IF src.company_id NOT IN (SELECT company_id FROM public.company_lineage(p_company_id)) THEN
      RAISE EXCEPTION 'existing source belongs to a company outside this company lineage';
    END IF;
    IF src.verification_status = 'rejected' THEN
      RAISE EXCEPTION 'existing source was rejected; resolve it before reuse';
    END IF;
    IF src.verification_status <> 'verified' THEN
      UPDATE public.sources SET verification_status = 'verified', verified_by = uid, verified_at = now()
       WHERE id = src.id RETURNING * INTO src;
    END IF;
  ELSE
    INSERT INTO public.sources (company_id, url, normalized_hostname, publication_name, source_title,
      source_type, tier, retrieved_date, source_language, verification_status, verified_by, verified_at)
    VALUES (p_company_id, canon, host, p_publication_name, p_source_title,
      'official_site', 'tier_b', current_date, p_source_language, 'verified', uid, now())
    RETURNING * INTO src;
  END IF;

  -- Attach only the explicitly selected, compatible facts (idempotent).
  FOREACH k IN ARRAY (SELECT array_agg(DISTINCT x) FROM unnest(p_field_keys) x) LOOP
    SELECT * INTO f FROM public.company_fact_fields WHERE key = k AND active;
    IF NOT FOUND THEN RAISE EXCEPTION 'unknown or inactive field %', k; END IF;
    IF NOT public.source_satisfies_policy(src.id, p_company_id, f.evidence_policy) THEN
      RAISE EXCEPTION 'official source does not satisfy evidence policy % of field %', f.evidence_policy, k;
    END IF;
    IF f.storage = 'dynamic' THEN
      SELECT id INTO vid FROM public.company_fact_values
       WHERE company_id = p_company_id AND field_key = k AND is_current;
      IF vid IS NULL THEN RAISE EXCEPTION 'field % has no current value to support', k; END IF;
      INSERT INTO public.company_fact_sources (company_id, field_key, fact_value_id, source_id, note, created_by, updated_by)
      VALUES (p_company_id, k, vid, src.id, p_note, uid, uid)
      ON CONFLICT (fact_value_id, source_id) WHERE fact_value_id IS NOT NULL DO NOTHING;
    ELSE
      INSERT INTO public.company_fact_sources (company_id, field_key, fact_value_id, source_id, note, created_by, updated_by)
      VALUES (p_company_id, k, NULL, src.id, p_note, uid, uid)
      ON CONFLICT (company_id, field_key, source_id) WHERE fact_value_id IS NULL DO NOTHING;
    END IF;
  END LOOP;

  RETURN src.id;
END $$;
REVOKE ALL ON FUNCTION public.review_confirm_official_source(uuid, text, text, text, text[], boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_confirm_official_source(uuid, text, text, text, text[], boolean, text, text) TO authenticated;