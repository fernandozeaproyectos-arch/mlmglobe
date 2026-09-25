DROP VIEW public.public_site_settings, public.public_institutional_pages, public.public_sponsorship_placements;

CREATE FUNCTION private.public_site_settings()
RETURNS TABLE (production_origin text, descriptor_en text, descriptor_es text, wordmark_text text, logo_url text, favicon_url text,
  social_image_url text, contact_editorial text, contact_corrections text, contact_partnerships text, social_links jsonb,
  privacy_consent_version text, forms_enabled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.production_origin, s.descriptor_en, s.descriptor_es, s.wordmark_text, s.logo_url, s.favicon_url, s.social_image_url,
    CASE WHEN s.contact_editorial_configured THEN s.contact_editorial END,
    CASE WHEN s.contact_corrections_configured THEN s.contact_corrections END,
    CASE WHEN s.contact_partnerships_configured THEN s.contact_partnerships END,
    s.social_links,
    CASE WHEN s.privacy_consent_published THEN s.privacy_consent_version END,
    (s.privacy_consent_published AND EXISTS (SELECT 1 FROM public.institutional_pages p WHERE p.page_key = 'privacy' AND p.state = 'published'))
  FROM public.site_settings s $$;

CREATE FUNCTION private.public_institutional_pages()
RETURNS TABLE (page_key public.institutional_page_key, page_language public.article_language, title text, summary text,
  body_html text, version text, published_at timestamptz, updated_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.page_key, p.page_language, p.title, p.summary, p.body_html, p.version, p.published_at, p.updated_at
  FROM public.institutional_pages p WHERE p.state = 'published' $$;

CREATE FUNCTION private.public_sponsorship_placements()
RETURNS TABLE (placement public.placement_key, sponsor_name text, article_language public.article_language, article_slug text, title text, dek text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT sp.placement, sp.sponsor_name, a.article_language, a.slug, a.title, a.dek
  FROM public.sponsorship_placements sp JOIN public.articles a ON a.id = sp.article_id
  WHERE sp.active AND a.nature = 'partner' AND a.state IN ('published','corrected') AND private.article_public(a.id)
    AND (sp.starts_at IS NULL OR sp.starts_at <= now()) AND (sp.ends_at IS NULL OR sp.ends_at > now()) $$;

REVOKE EXECUTE ON FUNCTION private.public_site_settings(), private.public_institutional_pages(), private.public_sponsorship_placements() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.public_site_settings(), private.public_institutional_pages(), private.public_sponsorship_placements() TO anon, authenticated, service_role;

CREATE VIEW public.public_site_settings WITH (security_invoker = true) AS
  SELECT production_origin, descriptor_en, descriptor_es, wordmark_text, logo_url, favicon_url, social_image_url,
    contact_editorial, contact_corrections, contact_partnerships, social_links, privacy_consent_version, forms_enabled
  FROM private.public_site_settings();
CREATE VIEW public.public_institutional_pages WITH (security_invoker = true) AS
  SELECT page_key, page_language, title, summary, body_html, version, published_at, updated_at FROM private.public_institutional_pages();
CREATE VIEW public.public_sponsorship_placements WITH (security_invoker = true) AS
  SELECT placement, sponsor_name, article_language, article_slug, title, dek FROM private.public_sponsorship_placements();
GRANT SELECT ON public.public_site_settings, public.public_institutional_pages, public.public_sponsorship_placements TO anon, authenticated;