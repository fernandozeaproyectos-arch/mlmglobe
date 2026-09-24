-- =====================================================================
-- 0001 FOUNDATIONS: enums, helper functions, profiles, desks, countries
-- All exposed tables: RLS enabled, NO policies => deny by default.
-- =====================================================================

-- ---------- Enums ----------
CREATE TYPE public.article_language AS ENUM ('en','es');
CREATE TYPE public.company_status AS ENUM ('active','suspended','closed','acquired');
CREATE TYPE public.market_status AS ENUM ('operating','announced','pre_launch','withdrawn');
CREATE TYPE public.domain_status AS ENUM ('unverified','verified','rejected');
CREATE TYPE public.domain_type AS ENUM ('corporate','market','legacy','other');
CREATE TYPE public.person_type AS ENUM ('executive','founder','field_leader','distributor','specialist','other');
CREATE TYPE public.article_format AS ENUM ('brief','news','analysis','interview','profile','release');
CREATE TYPE public.article_nature AS ENUM ('editorial','partner');
CREATE TYPE public.partner_type AS ENUM ('sponsored_article','sponsored_interview','press_release_distribution','company_profile','event_coverage');
CREATE TYPE public.article_state AS ENUM ('draft','pending_verification','in_review','pending_translation','scheduled','published','corrected','retired');
CREATE TYPE public.source_type AS ENUM ('official_site','newsroom','regulator','court','financial_report','securities_filing','business_registry','trademark_registry','association','self_regulatory','media','press_release_service','direct_interview','company_statement','app_store','job_board','social_account','other');
CREATE TYPE public.source_role AS ENUM ('primary','attribution','supporting','document','statement','data','background');
CREATE TYPE public.user_role AS ENUM ('admin','editor','author','reviewer','translator','commercial');
CREATE TYPE public.figure_basis AS ENUM ('audited','company_reported','editorially_estimated');
CREATE TYPE public.source_verification_status AS ENUM ('unverified','verified','rejected');
CREATE TYPE public.evidence_policy AS ENUM ('official_company','authoritative_external','official_or_authoritative');
CREATE TYPE public.company_fact_value_type AS ENUM ('text','integer','numeric','boolean','date','url','country','company','json');
CREATE TYPE public.company_fact_storage AS ENUM ('core_column','dynamic');
CREATE TYPE public.source_tier AS ENUM ('tier_a','tier_b','tier_c','tier_d','tier_e');
CREATE TYPE public.editorial_desk AS ENUM ('direction','global_monitoring','latam','asia_pacific','legal_compliance');
CREATE TYPE public.signal_priority AS ENUM ('routine','elevated','immediate');
CREATE TYPE public.editorial_risk AS ENUM ('routine','enhanced');
CREATE TYPE public.response_status AS ENUM ('requested','received','declined','no_response');
CREATE TYPE public.watch_check_result AS ENUM ('findings','no_findings','error');
CREATE TYPE public.watch_kind AS ENUM ('company_newsroom','investor_relations','securities_filing','regulator','court_docket','business_registry','trademark_registry','association_report','self_regulatory_body','app_store_listing','job_board','market_selector_page','social_account','compensation_plan_page','event_calendar','media_outlet','other');
CREATE TYPE public.watch_cadence AS ENUM ('daily','weekly','monthly','quarterly','ad_hoc');
CREATE TYPE public.watch_status AS ENUM ('active','paused','retired');
CREATE TYPE public.signal_status AS ENUM ('new','triaged','discarded','converted');

-- ---------- Domains ----------
CREATE DOMAIN public.slug_text AS text
  CHECK (VALUE ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(VALUE) <= 160);

-- ---------- Pure helper functions ----------

-- BCP 47 language tag (language[-Script][-REGION][-variant]*), e.g. en, es, pt-BR, zh-Hant.
CREATE OR REPLACE FUNCTION public.is_valid_bcp47(p text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p IS NOT NULL AND p ~ '^[a-z]{2,3}(-[A-Z][a-z]{3})?(-([A-Z]{2}|[0-9]{3}))?(-([A-Za-z0-9]{5,8}|[0-9][A-Za-z0-9]{3}))*$'
$$;

-- Hostname: lowercase, no scheme, userinfo, path, query, fragment, port, trailing dot or leading www.
CREATE OR REPLACE FUNCTION public.normalize_hostname(p text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE h text;
BEGIN
  IF p IS NULL THEN RETURN NULL; END IF;
  h := lower(btrim(p));
  h := regexp_replace(h, '^[a-z][a-z0-9+.-]*://', '');
  h := regexp_replace(h, '^//', '');
  h := regexp_replace(h, '[/?#\\].*$', '');
  h := regexp_replace(h, '^.*@', '');
  h := regexp_replace(h, ':[0-9]*$', '');
  h := regexp_replace(h, '\.+$', '');
  h := regexp_replace(h, '^(www\.)+', '');
  IF h = '' THEN RETURN NULL; END IF;
  RETURN h;
END $$;

CREATE OR REPLACE FUNCTION public.is_valid_hostname(p text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p IS NOT NULL
     AND length(p) <= 253
     AND p ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$'
     AND p !~ '^www\.'
$$;

-- URL normalization: lowercase scheme/host, drop fragment, default port, tracking params,
-- collapse repeated slashes (incl. duplicate trailing slashes). Meaningful params kept in order;
-- a parameter present with an empty value (e.g. "q=") is preserved.
CREATE OR REPLACE FUNCTION public.normalize_url(p text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  m text[]; scheme text; host text; port text; path text; query text;
  part text; k text; kept text[] := '{}';
BEGIN
  IF p IS NULL THEN RETURN NULL; END IF;
  m := regexp_match(btrim(p), '^([A-Za-z][A-Za-z0-9+.-]*)://(?:[^@/?#]*@)?([^/?#:]+)(?::([0-9]*))?([^?#]*)(?:\?([^#]*))?(?:#.*)?$');
  IF m IS NULL THEN RETURN NULL; END IF;
  scheme := lower(m[1]); host := regexp_replace(lower(m[2]), '\.+$', '');
  port := nullif(m[3], ''); path := coalesce(m[4], ''); query := m[5];
  IF scheme NOT IN ('http','https') THEN RETURN NULL; END IF;
  IF (scheme = 'http' AND port = '80') OR (scheme = 'https' AND port = '443') THEN port := NULL; END IF;
  path := regexp_replace(path, '/{2,}', '/', 'g');
  IF path = '' THEN path := '/'; END IF;
  IF query IS NOT NULL AND query <> '' THEN
    FOREACH part IN ARRAY string_to_array(query, '&') LOOP
      CONTINUE WHEN part = '';
      k := lower(split_part(part, '=', 1));
      CONTINUE WHEN k ~ '^utm_' OR k IN ('gclid','fbclid','msclkid','dclid','gbraid','wbraid','yclid','mc_cid','mc_eid','_ga','_gl','igshid','ref_src','spm','_hsenc','_hsmi','mkt_tok','oly_anon_id','oly_enc_id','vero_id');
      kept := kept || part;
    END LOOP;
  END IF;
  RETURN scheme || '://' || host || coalesce(':' || port, '') || path
         || CASE WHEN array_length(kept, 1) > 0 THEN '?' || array_to_string(kept, '&') ELSE '' END;
END $$;

CREATE OR REPLACE FUNCTION public.is_http_url(p text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p IS NOT NULL AND public.normalize_url(p) IS NOT NULL
$$;

-- HTML safety: rejects scripts, dangerous embedding tags, inline handlers and unsafe URL schemes.
CREATE OR REPLACE FUNCTION public.is_safe_html(p text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p IS NULL OR NOT (
       p ~* '<\s*/?\s*(script|iframe|frame|frameset|object|embed|applet|base|form|input|button|meta|link|style|svg|math|template|noscript)\b'
    OR p ~* '<[^>]*[\s/"''`]on[a-z]+\s*='
    OR p ~* 'j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t\s*:'
    OR p ~* 'v\s*b\s*s\s*c\s*r\s*i\s*p\s*t\s*:'
    OR p ~* '(href|src|srcset|action|formaction|poster|background|xlink:href|data)\s*=\s*["'']?\s*(data|file|blob|filesystem)\s*:'
    OR p ~* '(href|src|srcset|action|poster|background)\s*=\s*["'']?[^"''>\s]*&#'
    OR p ~* 'expression\s*\('
    OR p ~* 'url\s*\(\s*["'']?\s*(javascript|vbscript|data)'
  )
$$;

-- Light write-time sanitation (comments, NUL chars, whitespace); unsafe content is then rejected.
CREATE OR REPLACE FUNCTION public.sanitize_html(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN p IS NULL THEN NULL
    ELSE btrim(regexp_replace(replace(p, chr(1), ''), '<!--.*?-->', '', 'g')) END
$$;

-- ---------- Timestamp trigger (tables without actor columns) ----------
CREATE OR REPLACE FUNCTION public.tg_set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- ---------- Profiles ----------
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text,
  role public.user_role,
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Role helpers (SECURITY DEFINER to read profiles under RLS without recursion).
CREATE OR REPLACE FUNCTION public.has_active_role(_uid uuid, _roles public.user_role[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = _uid AND active AND role = ANY(_roles))
$$;

CREATE OR REPLACE FUNCTION public.is_admin(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_active_role(_uid, ARRAY['admin']::public.user_role[])
$$;

-- Trusted backend context: no end-user JWT and running as a privileged database role.
CREATE OR REPLACE FUNCTION public.is_privileged_context()
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT auth.uid() IS NULL AND current_user IN ('postgres','service_role','supabase_admin')
$$;

-- Generic audit trigger: updated_at + created_by / updated_by from the signed-in user.
CREATE OR REPLACE FUNCTION public.tg_audit()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := coalesce(NEW.created_at, now());
    NEW.updated_at := NEW.created_at;
    NEW.created_by := coalesce(auth.uid(), NEW.created_by);
    NEW.updated_by := coalesce(auth.uid(), NEW.updated_by, NEW.created_by);
  ELSE
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
    NEW.updated_at := now();
    NEW.updated_by := coalesce(auth.uid(), NEW.updated_by);
  END IF;
  RETURN NEW;
END $$;

-- Only administrators (or trusted backend) may set role or activate a profile.
CREATE OR REPLACE FUNCTION public.tg_profiles_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE allowed boolean := public.is_privileged_context() OR public.is_admin(auth.uid());
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT allowed THEN
      NEW.role := NULL;
      NEW.active := false;
    END IF;
    NEW.created_at := now(); NEW.updated_at := now();
  ELSE
    IF NEW.id <> OLD.id THEN RAISE EXCEPTION 'profile id is immutable'; END IF;
    IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.active IS DISTINCT FROM OLD.active) AND NOT allowed THEN
      RAISE EXCEPTION 'only an administrator may change a profile role or activation' USING ERRCODE = '42501';
    END IF;
    NEW.created_at := OLD.created_at;
    NEW.updated_at := now();
    NEW.updated_by := coalesce(auth.uid(), NEW.updated_by);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER profiles_guard BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.tg_profiles_guard();

-- Creates the caller's own inactive, role-less profile (idempotent).
CREATE OR REPLACE FUNCTION public.ensure_my_profile(p_full_name text DEFAULT NULL)
RETURNS public.profiles LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.profiles;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.profiles (id, full_name, role, active)
  VALUES (auth.uid(), p_full_name, NULL, false)
  ON CONFLICT (id) DO NOTHING;
  SELECT * INTO r FROM public.profiles WHERE id = auth.uid();
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.ensure_my_profile(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_my_profile(text) TO authenticated;

-- ---------- Profile desks ----------
CREATE TABLE public.profile_desks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  desk public.editorial_desk NOT NULL,
  starts_at date NOT NULL DEFAULT current_date,
  ends_at date,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CONSTRAINT profile_desks_dates CHECK (ends_at IS NULL OR ends_at >= starts_at),
  CONSTRAINT profile_desks_closed_inactive CHECK (NOT (active AND ends_at IS NOT NULL AND ends_at < starts_at))
);
CREATE UNIQUE INDEX profile_desks_one_active ON public.profile_desks (profile_id, desk) WHERE active;
CREATE UNIQUE INDEX profile_desks_history ON public.profile_desks (profile_id, desk, starts_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profile_desks TO authenticated;
GRANT ALL ON public.profile_desks TO service_role;
ALTER TABLE public.profile_desks ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER profile_desks_audit BEFORE INSERT OR UPDATE ON public.profile_desks
  FOR EACH ROW EXECUTE FUNCTION public.tg_audit();

-- ---------- Countries ----------
CREATE TABLE public.countries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  iso_code text NOT NULL UNIQUE CHECK (iso_code ~ '^[A-Z]{2}$'),
  region text NOT NULL,
  name_en text NOT NULL,
  name_es text NOT NULL,
  slug_en public.slug_text NOT NULL UNIQUE,
  slug_es public.slug_text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.countries TO authenticated;
GRANT ALL ON public.countries TO service_role;
ALTER TABLE public.countries ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER countries_updated_at BEFORE UPDATE ON public.countries
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();