-- =====================================================================
-- 0004 PEOPLE, AUTHORS, MEDIA, TAXONOMY, ARTICLES, WORKFLOW HISTORY
-- =====================================================================

CREATE OR REPLACE FUNCTION public.is_link_array(p jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT jsonb_typeof(p) = 'array' AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(p) e
    WHERE NOT (
      (jsonb_typeof(e) = 'string' AND public.is_http_url(e #>> '{}'))
      OR (jsonb_typeof(e) = 'object' AND jsonb_typeof(e->'url') = 'string' AND public.is_http_url(e->>'url'))
    )
  )
$$;

-- ---------- people ----------
CREATE TABLE public.people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (btrim(full_name) <> ''),
  slug public.slug_text NOT NULL UNIQUE,
  person_type public.person_type NOT NULL,
  biography_en text,
  biography_es text,
  country_id uuid REFERENCES public.countries(id) ON DELETE RESTRICT,
  public_links jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (public.is_link_array(public_links)),
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- ---------- company_people ----------
CREATE TABLE public.company_people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id uuid NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  role_title text NOT NULL CHECK (btrim(role_title) <> ''),
  rank_title text,
  start_date date,
  end_date date,
  source_id uuid NOT NULL REFERENCES public.sources(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT company_people_dates CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);
CREATE INDEX company_people_company_idx ON public.company_people (company_id);
CREATE INDEX company_people_person_idx ON public.company_people (person_id);

-- ---------- company_markets ----------
CREATE TABLE public.company_markets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  country_id uuid NOT NULL REFERENCES public.countries(id) ON DELETE RESTRICT,
  entry_date date,
  exit_date date,
  status public.market_status NOT NULL,
  operation_type text,
  source_id uuid NOT NULL REFERENCES public.sources(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT company_markets_dates CHECK (exit_date IS NULL OR entry_date IS NULL OR exit_date >= entry_date)
);
CREATE INDEX company_markets_company_idx ON public.company_markets (company_id);
CREATE INDEX company_markets_country_idx ON public.company_markets (country_id);

-- ---------- authors ----------
CREATE TABLE public.authors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  display_name text NOT NULL CHECK (btrim(display_name) <> ''),
  slug public.slug_text NOT NULL UNIQUE,
  bio_en text,
  bio_es text,
  credentials text,
  public_links jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (public.is_link_array(public_links)),
  active boolean NOT NULL DEFAULT true,
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- ---------- media_assets ----------
CREATE TABLE public.media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_path text NOT NULL UNIQUE CHECK (btrim(storage_path) <> ''),
  original_path text,                       -- private
  credit text,
  rights_basis text NOT NULL CHECK (btrim(rights_basis) <> ''),
  rights_internal_notes text,               -- private
  alt_en text,
  alt_es text,
  caption_en text,
  caption_es text,
  width integer CHECK (width IS NULL OR width > 0),
  height integer CHECK (height IS NULL OR height > 0),
  mime_type text NOT NULL CHECK (mime_type ~ '^image/(jpeg|png|webp|avif|gif)$'),
  variants jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(variants) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- ---------- editorial_settings (singleton) ----------
CREATE TABLE public.editorial_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  default_article_image_id uuid NOT NULL REFERENCES public.media_assets(id) ON DELETE RESTRICT,
  fallback_alt_en text NOT NULL CHECK (length(btrim(fallback_alt_en)) >= 3 AND lower(btrim(fallback_alt_en)) NOT IN ('decorative','image','photo','none')),
  fallback_alt_es text NOT NULL CHECK (length(btrim(fallback_alt_es)) >= 3 AND lower(btrim(fallback_alt_es)) NOT IN ('decorativa','decorativo','imagen','foto','ninguno')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);
CREATE OR REPLACE FUNCTION public.tg_admin_only()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT (public.is_privileged_context() OR public.is_admin(auth.uid())) THEN
    RAISE EXCEPTION 'only an administrator may change %', TG_TABLE_NAME USING ERRCODE = '42501';
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
CREATE TRIGGER editorial_settings_admin_only BEFORE INSERT OR UPDATE OR DELETE ON public.editorial_settings
  FOR EACH ROW EXECUTE FUNCTION public.tg_admin_only();

-- ---------- topics ----------
CREATE TABLE public.topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name_en text NOT NULL CHECK (btrim(name_en) <> ''),
  name_es text NOT NULL CHECK (btrim(name_es) <> ''),
  slug_en public.slug_text NOT NULL UNIQUE,
  slug_es public.slug_text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true,
  is_public boolean NOT NULL DEFAULT false,
  fallback_image_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- ---------- articles ----------
CREATE TABLE public.articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_language public.article_language NOT NULL,
  title text NOT NULL CHECK (btrim(title) <> ''),
  slug public.slug_text NOT NULL,
  dek text,
  body_html text NOT NULL DEFAULT '' CHECK (public.is_safe_html(body_html)),
  format public.article_format NOT NULL,
  nature public.article_nature NOT NULL,
  partner_type public.partner_type,
  state public.article_state NOT NULL DEFAULT 'draft',
  author_id uuid NOT NULL REFERENCES public.authors(id) ON DELETE RESTRICT,
  primary_source_id uuid REFERENCES public.sources(id) ON DELETE RESTRICT,
  featured_image_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  editorial_risk public.editorial_risk NOT NULL DEFAULT 'routine',
  risk_reason text,
  risk_lowered_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  risk_lowered_at timestamptz,
  scheduled_for timestamptz,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT articles_language_slug UNIQUE (article_language, slug),
  CONSTRAINT articles_partner_type_iff_partner CHECK ((nature = 'partner') = (partner_type IS NOT NULL)),
  CONSTRAINT articles_release_classification CHECK (
    (format = 'release') = (nature = 'partner' AND partner_type = 'press_release_distribution')
  ),
  CONSTRAINT articles_enhanced_reason CHECK (editorial_risk = 'routine' OR (risk_reason IS NOT NULL AND btrim(risk_reason) <> '')),
  CONSTRAINT articles_risk_lowered_pair CHECK ((risk_lowered_by IS NULL) = (risk_lowered_at IS NULL)),
  CONSTRAINT articles_scheduled_needs_time CHECK (state <> 'scheduled' OR scheduled_for IS NOT NULL),
  CONSTRAINT articles_published_needs_time CHECK (state NOT IN ('published','corrected') OR published_at IS NOT NULL)
);
CREATE INDEX articles_state_idx ON public.articles (state, published_at);
CREATE INDEX articles_author_idx ON public.articles (author_id);

CREATE OR REPLACE FUNCTION public.tg_articles_write()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.body_html := public.sanitize_html(NEW.body_html);
  IF NOT public.is_safe_html(NEW.body_html) THEN
    RAISE EXCEPTION 'body_html contains scripts, inline handlers or unsafe URLs';
  END IF;
  IF NEW.dek IS NOT NULL AND NOT public.is_safe_html(NEW.dek) THEN
    RAISE EXCEPTION 'dek contains unsafe markup';
  END IF;
  -- Lowering enhanced risk is an explicit, attributed act.
  IF TG_OP = 'UPDATE' AND OLD.editorial_risk = 'enhanced' AND NEW.editorial_risk = 'routine' THEN
    IF auth.uid() IS NULL AND NEW.risk_lowered_by IS NULL THEN
      RAISE EXCEPTION 'lowering editorial risk requires an identified editor';
    END IF;
    NEW.risk_lowered_by := coalesce(auth.uid(), NEW.risk_lowered_by);
    NEW.risk_lowered_at := now();
  ELSIF TG_OP = 'UPDATE' AND NEW.editorial_risk = 'enhanced' AND OLD.editorial_risk = 'routine' THEN
    NEW.risk_lowered_by := NULL; NEW.risk_lowered_at := NULL;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.risk_lowered_by := OLD.risk_lowered_by; NEW.risk_lowered_at := OLD.risk_lowered_at;
  ELSIF TG_OP = 'INSERT' THEN
    NEW.risk_lowered_by := NULL; NEW.risk_lowered_at := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER articles_write BEFORE INSERT OR UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION public.tg_articles_write();

-- ---------- junctions ----------
CREATE TABLE public.article_companies (
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  response_required boolean NOT NULL DEFAULT false,   -- private workflow metadata
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  PRIMARY KEY (article_id, company_id)
);
CREATE INDEX article_companies_company_idx ON public.article_companies (company_id);

CREATE TABLE public.article_people (
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  person_id uuid NOT NULL REFERENCES public.people(id) ON DELETE RESTRICT,
  response_required boolean NOT NULL DEFAULT false,   -- private workflow metadata
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  PRIMARY KEY (article_id, person_id)
);
CREATE INDEX article_people_person_idx ON public.article_people (person_id);

CREATE TABLE public.article_countries (
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  country_id uuid NOT NULL REFERENCES public.countries(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  PRIMARY KEY (article_id, country_id)
);
CREATE INDEX article_countries_country_idx ON public.article_countries (country_id);

CREATE TABLE public.article_topics (
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  PRIMARY KEY (article_id, topic_id)
);
CREATE INDEX article_topics_topic_idx ON public.article_topics (topic_id);

CREATE TABLE public.article_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  source_id uuid NOT NULL REFERENCES public.sources(id) ON DELETE RESTRICT,
  role public.source_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT article_sources_pair UNIQUE (article_id, source_id)
);
CREATE UNIQUE INDEX article_sources_one_primary ON public.article_sources (article_id) WHERE role = 'primary';
CREATE INDEX article_sources_source_idx ON public.article_sources (source_id);

-- Public citation roles are fixed by definition (no suppression switch).
CREATE OR REPLACE FUNCTION public.is_public_citation_role(p public.source_role)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p IN ('primary','attribution')
$$;

-- primary_source_id must equal the attached primary source (checked at commit).
CREATE OR REPLACE FUNCTION public.check_article_primary_source(p_article_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
DECLARE a_src uuid; j_src uuid;
BEGIN
  SELECT primary_source_id INTO a_src FROM public.articles WHERE id = p_article_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT source_id INTO j_src FROM public.article_sources WHERE article_id = p_article_id AND role = 'primary';
  IF a_src IS DISTINCT FROM j_src THEN
    RAISE EXCEPTION 'articles.primary_source_id must match the attached primary source (article %)', p_article_id;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.tg_article_primary_consistency()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'articles' THEN
    PERFORM public.check_article_primary_source(NEW.id);
  ELSE
    IF TG_OP IN ('INSERT','UPDATE') THEN PERFORM public.check_article_primary_source(NEW.article_id); END IF;
    IF TG_OP IN ('UPDATE','DELETE') THEN PERFORM public.check_article_primary_source(OLD.article_id); END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER articles_primary_consistency AFTER INSERT OR UPDATE ON public.articles
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.tg_article_primary_consistency();
CREATE CONSTRAINT TRIGGER article_sources_primary_consistency AFTER INSERT OR UPDATE OR DELETE ON public.article_sources
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.tg_article_primary_consistency();

-- ---------- article_responses ----------
CREATE TABLE public.article_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  company_id uuid,
  person_id uuid,
  response_status public.response_status NOT NULL,
  requested_at timestamptz,
  received_at timestamptz,
  response_text text,
  source_id uuid REFERENCES public.sources(id) ON DELETE RESTRICT,
  internal_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT article_responses_one_subject CHECK (num_nonnulls(company_id, person_id) = 1),
  -- subject must already be attached to the article; the FK also blocks detaching it
  CONSTRAINT article_responses_company_attached FOREIGN KEY (article_id, company_id)
    REFERENCES public.article_companies (article_id, company_id) ON DELETE RESTRICT,
  CONSTRAINT article_responses_person_attached FOREIGN KEY (article_id, person_id)
    REFERENCES public.article_people (article_id, person_id) ON DELETE RESTRICT,
  CONSTRAINT article_responses_received CHECK (
    response_status <> 'received' OR (response_text IS NOT NULL AND btrim(response_text) <> '') OR source_id IS NOT NULL
  ),
  CONSTRAINT article_responses_dates CHECK (received_at IS NULL OR requested_at IS NULL OR received_at >= requested_at)
);
CREATE UNIQUE INDEX article_responses_company_uniq ON public.article_responses (article_id, company_id) WHERE company_id IS NOT NULL;
CREATE UNIQUE INDEX article_responses_person_uniq ON public.article_responses (article_id, person_id) WHERE person_id IS NOT NULL;

-- Detaching a subject needs explicit resolution: clear response_required (and delete any response row) first.
CREATE OR REPLACE FUNCTION public.tg_article_subject_detach_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.response_required THEN
    RAISE EXCEPTION 'subject still has response_required = true; resolve it explicitly before detaching';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER article_companies_detach_guard BEFORE DELETE ON public.article_companies
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION public.tg_article_subject_detach_guard();
CREATE TRIGGER article_people_detach_guard BEFORE DELETE ON public.article_people
  FOR EACH ROW WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION public.tg_article_subject_detach_guard();

-- ---------- translations ----------
CREATE TABLE public.translations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  target_article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT translations_no_self CHECK (source_article_id <> target_article_id)
);
CREATE UNIQUE INDEX translations_unordered_pair ON public.translations
  (LEAST(source_article_id, target_article_id), GREATEST(source_article_id, target_article_id));

CREATE OR REPLACE FUNCTION public.tg_translations_languages()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (SELECT article_language FROM public.articles WHERE id = NEW.source_article_id)
   = (SELECT article_language FROM public.articles WHERE id = NEW.target_article_id) THEN
    RAISE EXCEPTION 'translation articles must be in different languages';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER translations_languages BEFORE INSERT OR UPDATE ON public.translations
  FOR EACH ROW EXECUTE FUNCTION public.tg_translations_languages();

CREATE OR REPLACE FUNCTION public.tg_articles_language_locked()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.article_language <> OLD.article_language AND EXISTS (
    SELECT 1 FROM public.translations WHERE NEW.id IN (source_article_id, target_article_id)
  ) THEN
    RAISE EXCEPTION 'cannot change language of an article that has translations';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER articles_language_locked BEFORE UPDATE OF article_language ON public.articles
  FOR EACH ROW EXECUTE FUNCTION public.tg_articles_language_locked();

-- ---------- glossary_terms ----------
CREATE TABLE public.glossary_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_language public.article_language NOT NULL,
  term text NOT NULL CHECK (btrim(term) <> ''),
  slug public.slug_text NOT NULL,
  definition_html text NOT NULL DEFAULT '' CHECK (public.is_safe_html(definition_html)),
  counterpart_term_id uuid REFERENCES public.glossary_terms(id) ON DELETE SET NULL,
  workflow_state public.article_state NOT NULL DEFAULT 'draft',
  translation_needed boolean NOT NULL DEFAULT false,
  translated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  source_id uuid REFERENCES public.sources(id) ON DELETE RESTRICT,
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT glossary_language_slug UNIQUE (term_language, slug),
  CONSTRAINT glossary_not_self CHECK (counterpart_term_id IS NULL OR counterpart_term_id <> id),
  CONSTRAINT glossary_review_pair CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL))
);
CREATE OR REPLACE FUNCTION public.tg_glossary_counterpart_language()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.counterpart_term_id IS NOT NULL AND
     (SELECT term_language FROM public.glossary_terms WHERE id = NEW.counterpart_term_id) = NEW.term_language THEN
    RAISE EXCEPTION 'glossary counterpart must be in the other language';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER glossary_counterpart_language BEFORE INSERT OR UPDATE ON public.glossary_terms
  FOR EACH ROW EXECUTE FUNCTION public.tg_glossary_counterpart_language();

-- ---------- append-only history tables ----------
CREATE TABLE public.article_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE RESTRICT,
  corrected_at timestamptz NOT NULL DEFAULT now(),
  correction_text text NOT NULL CHECK (btrim(correction_text) <> ''),
  previous_snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);
CREATE INDEX article_corrections_article_idx ON public.article_corrections (article_id, corrected_at);

CREATE TABLE public.article_state_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE RESTRICT,
  from_state public.article_state,
  to_state public.article_state NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  changed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  previous_snapshot jsonb
);
CREATE INDEX article_state_history_article_idx ON public.article_state_history (article_id, changed_at);

CREATE TABLE public.editorial_activity_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  table_name text NOT NULL,
  action text NOT NULL CHECK (action IN ('INSERT','UPDATE','DELETE')),
  previous_snapshot jsonb,
  new_snapshot jsonb,
  CONSTRAINT activity_snapshots CHECK (
    (action = 'INSERT' AND previous_snapshot IS NULL AND new_snapshot IS NOT NULL)
    OR (action = 'UPDATE' AND previous_snapshot IS NOT NULL AND new_snapshot IS NOT NULL)
    OR (action = 'DELETE' AND previous_snapshot IS NOT NULL AND new_snapshot IS NULL)
  )
);
CREATE INDEX editorial_activity_log_time_idx ON public.editorial_activity_log (occurred_at);

CREATE OR REPLACE FUNCTION public.tg_append_only()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '42501';
END $$;
CREATE TRIGGER article_corrections_append_only BEFORE UPDATE OR DELETE ON public.article_corrections
  FOR EACH ROW EXECUTE FUNCTION public.tg_append_only();
CREATE TRIGGER article_state_history_append_only BEFORE UPDATE OR DELETE ON public.article_state_history
  FOR EACH ROW EXECUTE FUNCTION public.tg_append_only();
CREATE TRIGGER editorial_activity_log_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON public.editorial_activity_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.tg_append_only();

-- Corrections always carry the article's complete previous snapshot.
CREATE OR REPLACE FUNCTION public.tg_article_corrections_snapshot()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  SELECT to_jsonb(a) INTO NEW.previous_snapshot FROM public.articles a WHERE a.id = NEW.article_id;
  NEW.created_by := coalesce(auth.uid(), NEW.created_by);
  NEW.created_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER article_corrections_snapshot BEFORE INSERT ON public.article_corrections
  FOR EACH ROW EXECUTE FUNCTION public.tg_article_corrections_snapshot();

-- Generic activity logger (SECURITY DEFINER so writes succeed while the log is locked by RLS).
CREATE OR REPLACE FUNCTION public.tg_log_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.editorial_activity_log (actor_id, table_name, action, previous_snapshot, new_snapshot)
  VALUES (
    auth.uid(), TG_TABLE_NAME, TG_OP,
    CASE WHEN TG_OP IN ('UPDATE','DELETE') THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP IN ('INSERT','UPDATE') THEN to_jsonb(NEW) END
  );
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.tg_log_activity() FROM PUBLIC, anon, authenticated;

-- ---------- Article publication guard + state history ----------
CREATE OR REPLACE FUNCTION public.article_publication_blockers(p_article_id uuid)
RETURNS text[] LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE a public.articles; b text[] := '{}'; n int;
BEGIN
  SELECT * INTO a FROM public.articles WHERE id = p_article_id;
  SELECT count(*) INTO n FROM public.article_sources WHERE article_id = p_article_id AND role = 'primary';
  IF n <> 1 THEN b := b || 'exactly_one_primary_source'; END IF;
  IF a.primary_source_id IS NULL THEN b := b || 'primary_source_id_missing'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
    WHERE x.article_id = p_article_id AND public.is_public_citation_role(x.role)
      AND s.verification_status = 'rejected'
  ) THEN b := b || 'rejected_public_citation'; END IF;
  -- tier_d public citations are always shown with publication name, title and URL.
  IF EXISTS (
    SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id
    WHERE x.article_id = p_article_id AND public.is_public_citation_role(x.role) AND s.tier = 'tier_d'
      AND (s.source_title IS NULL OR btrim(s.source_title) = '' OR btrim(s.publication_name) = '')
  ) THEN b := b || 'tier_d_citation_incomplete'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.authors WHERE id = a.author_id AND active) THEN
    b := b || 'author_inactive';
  END IF;
  IF btrim(coalesce(a.body_html, '')) = '' THEN b := b || 'empty_body'; END IF;
  IF a.featured_image_id IS NULL AND NOT EXISTS (SELECT 1 FROM public.editorial_settings) THEN
    b := b || 'no_lead_image_or_fallback';
  END IF;
  IF a.featured_image_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.media_assets m WHERE m.id = a.featured_image_id
      AND btrim(coalesce(CASE a.article_language WHEN 'en' THEN m.alt_en ELSE m.alt_es END, '')) = ''
  ) THEN b := b || 'lead_image_alt_missing'; END IF;
  RETURN b;
END $$;

CREATE OR REPLACE FUNCTION public.tg_articles_state()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE b text[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'draft' THEN RAISE EXCEPTION 'articles start in draft'; END IF;
    INSERT INTO public.article_state_history (article_id, from_state, to_state, changed_by, previous_snapshot)
    VALUES (NEW.id, NULL, NEW.state, auth.uid(), NULL);
    RETURN NULL;
  END IF;
  IF NEW.state IS DISTINCT FROM OLD.state THEN
    IF NEW.state IN ('scheduled','published','corrected') THEN
      b := public.article_publication_blockers(NEW.id);
      IF array_length(b, 1) > 0 THEN
        RAISE EXCEPTION 'article cannot enter state %: %', NEW.state, b;
      END IF;
    END IF;
    IF NEW.state = 'corrected' AND NOT EXISTS (SELECT 1 FROM public.article_corrections WHERE article_id = NEW.id) THEN
      RAISE EXCEPTION 'state corrected requires a recorded correction';
    END IF;
    INSERT INTO public.article_state_history (article_id, from_state, to_state, changed_by, previous_snapshot)
    VALUES (NEW.id, OLD.state, NEW.state, auth.uid(), to_jsonb(OLD));
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER articles_state AFTER INSERT OR UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION public.tg_articles_state();

-- Public-citation sources of a live article may not be silently removed or demoted.
CREATE OR REPLACE FUNCTION public.tg_article_sources_live_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF public.is_public_citation_role(OLD.role)
     AND (TG_OP = 'DELETE' OR NOT public.is_public_citation_role(NEW.role))
     AND EXISTS (SELECT 1 FROM public.articles WHERE id = OLD.article_id AND state IN ('scheduled','published','corrected'))
     AND pg_trigger_depth() = 1 THEN
    RAISE EXCEPTION 'a public citation of a scheduled or published article cannot be removed or suppressed';
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
CREATE TRIGGER article_sources_live_guard BEFORE UPDATE OR DELETE ON public.article_sources
  FOR EACH ROW EXECUTE FUNCTION public.tg_article_sources_live_guard();

-- ---------- audit + activity triggers ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['people','company_people','company_markets','authors','media_assets','editorial_settings',
    'topics','articles','article_companies','article_people','article_countries','article_topics','article_sources',
    'article_responses','translations','glossary_terms'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tg_audit()', t || '_audit', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['companies','company_domains','company_fact_fields','company_fact_values','company_fact_sources',
    'sources','people','company_people','company_markets','authors','media_assets','editorial_settings','topics','articles',
    'article_companies','article_people','article_countries','article_topics','article_sources','article_responses',
    'translations','glossary_terms','article_corrections','profiles','profile_desks'] LOOP
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tg_log_activity()', t || '_activity', t);
  END LOOP;
  -- grants + RLS (deny by default: no policies)
  FOREACH t IN ARRAY ARRAY['people','company_people','company_markets','authors','media_assets','editorial_settings',
    'topics','articles','article_companies','article_people','article_countries','article_topics','article_sources',
    'article_responses','translations','glossary_terms','article_corrections','article_state_history','editorial_activity_log'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO service_role;