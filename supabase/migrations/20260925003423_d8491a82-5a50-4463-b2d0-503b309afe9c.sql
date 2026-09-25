-- 0021 public layer support: settings, institutional pages, newsletter, partner inquiries, placements.
CREATE TYPE public.institutional_page_key AS ENUM ('about','editorial_policy','sources_verification','corrections_policy','partner_policy','contact','privacy','terms');
CREATE TYPE public.content_state AS ENUM ('draft','published');
CREATE TYPE public.newsletter_status AS ENUM ('pending_provider_confirmation','subscribed','unsubscribed','suppressed');
CREATE TYPE public.inquiry_status AS ENUM ('new','in_progress','closed','spam');
CREATE TYPE public.placement_key AS ENUM ('home_partner','article_footer','partner_index');

CREATE TABLE public.site_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  production_origin text CHECK (production_origin IS NULL OR production_origin ~ '^https://[a-z0-9.-]+$'),
  descriptor_en text NOT NULL DEFAULT 'Direct Selling News & Intelligence',
  descriptor_es text NOT NULL DEFAULT 'Noticias e inteligencia de venta directa',
  wordmark_text text NOT NULL DEFAULT 'MLM GLOBE' CHECK (length(wordmark_text) BETWEEN 1 AND 40),
  logo_url text CHECK (logo_url IS NULL OR public.is_http_url(logo_url)),
  favicon_url text CHECK (favicon_url IS NULL OR public.is_http_url(favicon_url)),
  social_image_url text CHECK (social_image_url IS NULL OR public.is_http_url(social_image_url)),
  contact_editorial text NOT NULL DEFAULT 'editorial@mlmglobe.com',
  contact_editorial_configured boolean NOT NULL DEFAULT false,
  contact_corrections text NOT NULL DEFAULT 'corrections@mlmglobe.com',
  contact_corrections_configured boolean NOT NULL DEFAULT false,
  contact_partnerships text NOT NULL DEFAULT 'partnerships@mlmglobe.com',
  contact_partnerships_configured boolean NOT NULL DEFAULT false,
  social_links jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (public.is_link_array(social_links)),
  privacy_consent_version text,
  privacy_consent_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id),
  CHECK (NOT privacy_consent_published OR privacy_consent_version IS NOT NULL)
);
GRANT SELECT, UPDATE ON public.site_settings TO authenticated;
GRANT ALL ON public.site_settings TO service_role;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY site_settings_read ON public.site_settings FOR SELECT TO authenticated USING (private.role_in('{admin}'));
CREATE POLICY site_settings_upd ON public.site_settings FOR UPDATE TO authenticated USING (private.role_in('{admin}')) WITH CHECK (private.role_in('{admin}'));
INSERT INTO public.site_settings (id) VALUES (true);
CREATE TRIGGER site_settings_updated BEFORE UPDATE ON public.site_settings FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

CREATE TABLE public.institutional_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_key public.institutional_page_key NOT NULL,
  page_language public.article_language NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  summary text CHECK (summary IS NULL OR length(summary) <= 300),
  body_html text NOT NULL CHECK (public.is_safe_html(body_html)),
  version text NOT NULL CHECK (length(version) BETWEEN 1 AND 40),
  state public.content_state NOT NULL DEFAULT 'draft',
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id),
  UNIQUE (page_key, page_language),
  CHECK (state = 'draft' OR published_at IS NOT NULL)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.institutional_pages TO authenticated;
GRANT ALL ON public.institutional_pages TO service_role;
ALTER TABLE public.institutional_pages ENABLE ROW LEVEL SECURITY;
CREATE POLICY inst_read ON public.institutional_pages FOR SELECT TO authenticated USING (private.role_in('{admin,editor}'));
CREATE POLICY inst_ins ON public.institutional_pages FOR INSERT TO authenticated WITH CHECK (private.role_in('{admin}'));
CREATE POLICY inst_upd ON public.institutional_pages FOR UPDATE TO authenticated USING (private.role_in('{admin}')) WITH CHECK (private.role_in('{admin}'));
CREATE POLICY inst_del ON public.institutional_pages FOR DELETE TO authenticated USING (private.role_in('{admin}'));
CREATE TRIGGER inst_updated BEFORE UPDATE ON public.institutional_pages FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

CREATE TABLE public.newsletter_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_normalized text NOT NULL CHECK (length(email_normalized) BETWEEN 6 AND 254 AND email_normalized = lower(email_normalized) AND email_normalized ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  edition_language public.article_language NOT NULL,
  consent_at timestamptz NOT NULL,
  consent_text_version text NOT NULL,
  source_path text CHECK (source_path IS NULL OR length(source_path) <= 300),
  status public.newsletter_status NOT NULL DEFAULT 'pending_provider_confirmation',
  unsubscribed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status IN ('unsubscribed','suppressed')) = (unsubscribed_at IS NOT NULL))
);
CREATE UNIQUE INDEX newsletter_one_live ON public.newsletter_subscriptions (email_normalized, edition_language)
  WHERE status IN ('pending_provider_confirmation','subscribed');
GRANT SELECT, UPDATE ON public.newsletter_subscriptions TO authenticated;
GRANT ALL ON public.newsletter_subscriptions TO service_role;
ALTER TABLE public.newsletter_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY nl_read ON public.newsletter_subscriptions FOR SELECT TO authenticated USING (private.role_in('{admin}'));
CREATE POLICY nl_upd ON public.newsletter_subscriptions FOR UPDATE TO authenticated USING (private.role_in('{admin}')) WITH CHECK (private.role_in('{admin}'));
CREATE TRIGGER nl_updated BEFORE UPDATE ON public.newsletter_subscriptions FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

CREATE TABLE public.partner_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 120),
  work_email text NOT NULL CHECK (length(work_email) <= 254 AND work_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  organization text NOT NULL CHECK (length(organization) BETWEEN 2 AND 160),
  website text CHECK (website IS NULL OR (length(website) <= 300 AND public.is_http_url(website))),
  country_id uuid REFERENCES public.countries(id),
  interest public.partner_type NOT NULL,
  message text NOT NULL CHECK (length(message) BETWEEN 10 AND 4000),
  inquiry_language public.article_language NOT NULL,
  source_path text CHECK (source_path IS NULL OR length(source_path) <= 300),
  consent_at timestamptz NOT NULL,
  privacy_version text NOT NULL,
  status public.inquiry_status NOT NULL DEFAULT 'new',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles(id)
);
CREATE INDEX partner_inquiries_status ON public.partner_inquiries (status, created_at DESC);
CREATE INDEX partner_inquiries_country ON public.partner_inquiries (country_id);
GRANT SELECT, UPDATE ON public.partner_inquiries TO authenticated;
GRANT ALL ON public.partner_inquiries TO service_role;
ALTER TABLE public.partner_inquiries ENABLE ROW LEVEL SECURITY;
CREATE POLICY pi_read ON public.partner_inquiries FOR SELECT TO authenticated USING (private.role_in('{admin,commercial}'));
CREATE POLICY pi_upd ON public.partner_inquiries FOR UPDATE TO authenticated USING (private.role_in('{admin,commercial}')) WITH CHECK (private.role_in('{admin,commercial}'));
CREATE TRIGGER pi_updated BEFORE UPDATE ON public.partner_inquiries FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

CREATE TABLE public.sponsorship_placements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  placement public.placement_key NOT NULL,
  article_id uuid NOT NULL REFERENCES public.articles(id),
  sponsor_name text NOT NULL CHECK (length(sponsor_name) BETWEEN 1 AND 120),
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id),
  updated_by uuid REFERENCES public.profiles(id),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX sponsorship_placements_article ON public.sponsorship_placements (article_id);
CREATE INDEX sponsorship_placements_live ON public.sponsorship_placements (placement) WHERE active;
CREATE FUNCTION public.tg_placement_partner_only() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.articles a WHERE a.id = NEW.article_id AND a.nature = 'partner') THEN
    RAISE EXCEPTION 'placement_requires_partner_article';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.tg_placement_partner_only() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER placement_partner_only BEFORE INSERT OR UPDATE ON public.sponsorship_placements FOR EACH ROW EXECUTE FUNCTION public.tg_placement_partner_only();
CREATE TRIGGER placement_updated BEFORE UPDATE ON public.sponsorship_placements FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sponsorship_placements TO authenticated;
GRANT ALL ON public.sponsorship_placements TO service_role;
ALTER TABLE public.sponsorship_placements ENABLE ROW LEVEL SECURITY;
CREATE POLICY sp_read ON public.sponsorship_placements FOR SELECT TO authenticated USING (private.role_in('{admin,editor,commercial}'));
CREATE POLICY sp_ins ON public.sponsorship_placements FOR INSERT TO authenticated WITH CHECK (private.role_in('{admin,commercial}'));
CREATE POLICY sp_upd ON public.sponsorship_placements FOR UPDATE TO authenticated USING (private.role_in('{admin,commercial}')) WITH CHECK (private.role_in('{admin,commercial}'));
CREATE POLICY sp_del ON public.sponsorship_placements FOR DELETE TO authenticated USING (private.role_in('{admin,commercial}'));

-- Private rate-limit counter (not exposed through the Data API).
CREATE TABLE private.form_rate_limits (
  bucket text NOT NULL,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, window_start)
);
REVOKE ALL ON private.form_rate_limits FROM PUBLIC, anon, authenticated;

-- Public submission entry points: SECURITY DEFINER in private, reachable only by service_role (server).
CREATE FUNCTION private.hit_rate_limit(p_bucket text, p_limit integer, p_window interval) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE w timestamptz := date_bin(p_window, now(), '2000-01-01'); n integer;
BEGIN
  DELETE FROM private.form_rate_limits WHERE window_start < now() - interval '1 day';
  INSERT INTO private.form_rate_limits AS r (bucket, window_start, hits) VALUES (p_bucket, w, 1)
  ON CONFLICT (bucket, window_start) DO UPDATE SET hits = r.hits + 1 RETURNING hits INTO n;
  RETURN n <= p_limit;
END $$;
REVOKE EXECUTE ON FUNCTION private.hit_rate_limit(text, integer, interval) FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO service_role;
GRANT EXECUTE ON FUNCTION private.hit_rate_limit(text, integer, interval) TO service_role;

-- Public-safe views.
CREATE VIEW public.public_site_settings WITH (security_invoker = false) AS
  SELECT s.production_origin, s.descriptor_en, s.descriptor_es, s.wordmark_text, s.logo_url, s.favicon_url, s.social_image_url,
    CASE WHEN s.contact_editorial_configured THEN s.contact_editorial END AS contact_editorial,
    CASE WHEN s.contact_corrections_configured THEN s.contact_corrections END AS contact_corrections,
    CASE WHEN s.contact_partnerships_configured THEN s.contact_partnerships END AS contact_partnerships,
    s.social_links,
    CASE WHEN s.privacy_consent_published THEN s.privacy_consent_version END AS privacy_consent_version,
    (s.privacy_consent_published AND EXISTS (SELECT 1 FROM public.institutional_pages p WHERE p.page_key = 'privacy' AND p.state = 'published')) AS forms_enabled
  FROM public.site_settings s;
CREATE VIEW public.public_institutional_pages WITH (security_invoker = false) AS
  SELECT p.page_key, p.page_language, p.title, p.summary, p.body_html, p.version, p.published_at, p.updated_at
  FROM public.institutional_pages p WHERE p.state = 'published';
CREATE VIEW public.public_sponsorship_placements WITH (security_invoker = false) AS
  SELECT sp.placement, sp.sponsor_name, pa.article_language, pa.slug AS article_slug, pa.title, pa.dek
  FROM public.sponsorship_placements sp
  JOIN public.articles a ON a.id = sp.article_id
  JOIN public.public_partner_articles pa ON pa.article_language = a.article_language AND pa.slug = a.slug
  WHERE sp.active AND (sp.starts_at IS NULL OR sp.starts_at <= now()) AND (sp.ends_at IS NULL OR sp.ends_at > now());
GRANT SELECT ON public.public_site_settings, public.public_institutional_pages, public.public_sponsorship_placements TO anon, authenticated;