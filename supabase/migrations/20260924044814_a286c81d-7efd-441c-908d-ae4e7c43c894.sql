-- =====================================================================
-- 0005 MONITORING REGISTRY: watchlist_items, watch_checks, watch_signals
-- =====================================================================

CREATE TABLE public.watchlist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key text NOT NULL UNIQUE CHECK (source_key ~ '^[a-z0-9][a-z0-9._:-]{1,127}$'),
  label text NOT NULL CHECK (btrim(label) <> ''),
  kind public.watch_kind NOT NULL,
  source_type_on_conversion public.source_type NOT NULL,
  url text NOT NULL,
  normalized_url text NOT NULL,
  normalized_hostname text NOT NULL,
  query_template text,
  tier public.source_tier NOT NULL,
  company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT,
  country_id uuid REFERENCES public.countries(id) ON DELETE RESTRICT,
  source_language text NOT NULL CHECK (public.is_valid_bcp47(source_language)),
  cadence public.watch_cadence NOT NULL,
  desk public.editorial_desk NOT NULL,
  status public.watch_status NOT NULL DEFAULT 'paused',
  owner_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_checked_at timestamptz,
  next_due_at timestamptz,
  is_competitor boolean NOT NULL DEFAULT false,
  requires_subscription boolean NOT NULL DEFAULT false,
  blocks_automation boolean NOT NULL DEFAULT false,
  verification_status public.source_verification_status NOT NULL DEFAULT 'unverified',
  verified_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  verified_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT watch_url_http CHECK (public.is_http_url(url)),
  CONSTRAINT watch_hostname_valid CHECK (public.is_valid_hostname(normalized_hostname)),
  CONSTRAINT watch_query_template CHECK (
    query_template IS NULL
    OR (length(query_template) - length(replace(query_template, '{query}', ''))) / length('{query}') = 1
  ),
  CONSTRAINT watch_verification CHECK (
    (verification_status = 'verified' AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
    OR (verification_status <> 'verified' AND verified_by IS NULL AND verified_at IS NULL)
  ),
  CONSTRAINT watch_active_requires_verified CHECK (status <> 'active' OR verification_status = 'verified'),
  CONSTRAINT watch_company_scope CHECK (
    kind NOT IN ('company_newsroom','investor_relations','securities_filing','app_store_listing','job_board',
                 'market_selector_page','social_account','compensation_plan_page','event_calendar')
    OR company_id IS NOT NULL
  ),
  CONSTRAINT watch_country_scope CHECK (
    kind NOT IN ('regulator','court_docket','business_registry','trademark_registry') OR country_id IS NOT NULL
  ),
  CONSTRAINT watch_next_due_only_active CHECK (next_due_at IS NULL OR (status = 'active' AND verification_status = 'verified')),
  CONSTRAINT watch_tier_by_type CHECK (
    CASE source_type_on_conversion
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
CREATE INDEX watchlist_items_due_idx ON public.watchlist_items (status, next_due_at);
CREATE INDEX watchlist_items_company_idx ON public.watchlist_items (company_id);
CREATE INDEX watchlist_items_normalized_url_idx ON public.watchlist_items (normalized_url);

CREATE OR REPLACE FUNCTION public.watch_cadence_interval(p public.watch_cadence)
RETURNS interval LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE p WHEN 'daily' THEN interval '1 day' WHEN 'weekly' THEN interval '7 days'
    WHEN 'monthly' THEN interval '1 month' WHEN 'quarterly' THEN interval '3 months' ELSE NULL END
$$;

CREATE OR REPLACE FUNCTION public.tg_watchlist_items_normalize()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.normalized_url := public.normalize_url(NEW.url);
  IF NEW.normalized_url IS NULL THEN RAISE EXCEPTION 'watchlist url must be an http(s) URL'; END IF;
  NEW.normalized_hostname := public.normalize_hostname(NEW.normalized_url);
  IF NEW.status = 'active' AND NEW.verification_status = 'verified' AND NEW.cadence <> 'ad_hoc' THEN
    NEW.next_due_at := coalesce(NEW.last_checked_at, now()) + public.watch_cadence_interval(NEW.cadence);
  ELSE
    NEW.next_due_at := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER watchlist_items_normalize BEFORE INSERT OR UPDATE ON public.watchlist_items
  FOR EACH ROW EXECUTE FUNCTION public.tg_watchlist_items_normalize();
CREATE TRIGGER watchlist_items_audit BEFORE INSERT OR UPDATE ON public.watchlist_items
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

-- ---------- watch_checks (immutable history) ----------
CREATE TABLE public.watch_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  watchlist_item_id uuid NOT NULL REFERENCES public.watchlist_items(id) ON DELETE RESTRICT,
  checked_at timestamptz NOT NULL DEFAULT now(),
  checked_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  result public.watch_check_result NOT NULL,
  notes text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT watch_checks_error CHECK (result <> 'error' OR (error_message IS NOT NULL AND btrim(error_message) <> '')),
  CONSTRAINT watch_checks_item_pair UNIQUE (id, watchlist_item_id)
);
CREATE INDEX watch_checks_item_idx ON public.watch_checks (watchlist_item_id, checked_at DESC);
CREATE TRIGGER watch_checks_immutable BEFORE UPDATE OR DELETE ON public.watch_checks
  FOR EACH ROW EXECUTE FUNCTION public.tg_append_only();

CREATE OR REPLACE FUNCTION public.tg_watch_checks_before()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.checked_by := coalesce(auth.uid(), NEW.checked_by);
  NEW.created_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER watch_checks_before BEFORE INSERT ON public.watch_checks
  FOR EACH ROW EXECUTE FUNCTION public.tg_watch_checks_before();

CREATE OR REPLACE FUNCTION public.tg_watch_checks_touch_item()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  UPDATE public.watchlist_items SET last_checked_at = greatest(coalesce(last_checked_at, NEW.checked_at), NEW.checked_at)
   WHERE id = NEW.watchlist_item_id;
  RETURN NULL;
END $$;
CREATE TRIGGER watch_checks_touch_item AFTER INSERT ON public.watch_checks
  FOR EACH ROW EXECUTE FUNCTION public.tg_watch_checks_touch_item();

-- ---------- watch_signals ----------
CREATE TABLE public.watch_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  watch_check_id uuid NOT NULL,
  watchlist_item_id uuid NOT NULL REFERENCES public.watchlist_items(id) ON DELETE RESTRICT,
  observed_at timestamptz NOT NULL DEFAULT now(),
  headline text NOT NULL CHECK (btrim(headline) <> ''),
  url text CHECK (url IS NULL OR public.is_http_url(url)),
  summary text,
  company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT,
  country_id uuid REFERENCES public.countries(id) ON DELETE RESTRICT,
  status public.signal_status NOT NULL DEFAULT 'new',
  priority public.signal_priority NOT NULL DEFAULT 'routine',
  immediate_reason text,
  requires_legal_review boolean NOT NULL DEFAULT false,
  follow_up_at timestamptz,
  assigned_desk public.editorial_desk,
  triaged_by uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  triaged_at timestamptz,
  article_id uuid REFERENCES public.articles(id) ON DELETE RESTRICT,
  source_id uuid REFERENCES public.sources(id) ON DELETE RESTRICT,
  discard_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  -- the signal and its check belong to the same watchlist item
  CONSTRAINT watch_signals_check_same_item FOREIGN KEY (watch_check_id, watchlist_item_id)
    REFERENCES public.watch_checks (id, watchlist_item_id) ON DELETE RESTRICT,
  CONSTRAINT watch_signals_converted CHECK (status <> 'converted' OR article_id IS NOT NULL),
  CONSTRAINT watch_signals_discarded CHECK (status <> 'discarded' OR (discard_reason IS NOT NULL AND btrim(discard_reason) <> '')),
  CONSTRAINT watch_signals_triage_pair CHECK ((triaged_by IS NULL) = (triaged_at IS NULL)),
  CONSTRAINT watch_signals_triaged_states CHECK (status = 'new' OR triaged_at IS NOT NULL),
  CONSTRAINT watch_signals_immediate CHECK (
    (priority = 'immediate') = (immediate_reason IS NOT NULL)
    AND (immediate_reason IS NULL OR immediate_reason IN
      ('lawsuit','regulatory_action','market_closure','acquisition','bankruptcy','business_model_change'))
  )
);
CREATE INDEX watch_signals_status_idx ON public.watch_signals (status, priority, observed_at DESC);
CREATE INDEX watch_signals_check_idx ON public.watch_signals (watch_check_id);
CREATE TRIGGER watch_signals_audit BEFORE INSERT OR UPDATE ON public.watch_signals
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

-- findings <=> at least one signal; no_findings/error => none (checked at commit)
CREATE OR REPLACE FUNCTION public.check_watch_check_signals(p_check_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
DECLARE r public.watch_check_result; n int;
BEGIN
  SELECT result INTO r FROM public.watch_checks WHERE id = p_check_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT count(*) INTO n FROM public.watch_signals WHERE watch_check_id = p_check_id;
  IF r = 'findings' AND n = 0 THEN RAISE EXCEPTION 'a findings check requires at least one signal'; END IF;
  IF r <> 'findings' AND n > 0 THEN RAISE EXCEPTION 'a % check cannot have signals', r; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.tg_watch_check_signals()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'watch_checks' THEN
    PERFORM public.check_watch_check_signals(NEW.id);
  ELSE
    IF TG_OP IN ('INSERT','UPDATE') THEN PERFORM public.check_watch_check_signals(NEW.watch_check_id); END IF;
    IF TG_OP IN ('UPDATE','DELETE') THEN PERFORM public.check_watch_check_signals(OLD.watch_check_id); END IF;
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER watch_checks_signals AFTER INSERT ON public.watch_checks
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.tg_watch_check_signals();
CREATE CONSTRAINT TRIGGER watch_signals_check_count AFTER INSERT OR UPDATE OR DELETE ON public.watch_signals
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.tg_watch_check_signals();

-- activity log, grants, deny-by-default RLS
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['watchlist_items','watch_signals'] LOOP
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tg_log_activity()', t || '_activity', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['watchlist_items','watch_checks','watch_signals'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;