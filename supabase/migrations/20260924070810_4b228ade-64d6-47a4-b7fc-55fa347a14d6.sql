-- 0011 Private authorization schema.
-- The `private` schema is NOT in the Data API exposed schemas. Every SECURITY DEFINER
-- function lives here with search_path = '' and fully schema-qualified references.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA private REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA private REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;

-- 1. Move the existing privileged functions out of the exposed schema.
ALTER FUNCTION public.has_active_role(uuid, public.user_role[]) SET SCHEMA private;
ALTER FUNCTION public.is_admin(uuid) SET SCHEMA private;
ALTER FUNCTION public.ensure_my_profile(text) SET SCHEMA private;
ALTER FUNCTION public.review_confirm_official_source(uuid, text, text, text, text[], boolean, text, text) SET SCHEMA private;
ALTER FUNCTION public.convert_signal_to_article(uuid, uuid, public.source_role) SET SCHEMA private;
ALTER FUNCTION public.publish_due_articles(integer) SET SCHEMA private;
ALTER FUNCTION public.refresh_watch_next_due() SET SCHEMA private;
ALTER FUNCTION public.tg_log_activity() SET SCHEMA private;
-- Cross-table writers fired by triggers become definer so RLS cannot silently skip them.
ALTER FUNCTION public.tg_articles_state() SET SCHEMA private;
ALTER FUNCTION public.force_enhanced_risk(uuid, text) SET SCHEMA private;

-- 2. Re-point callers to the new schema.
DO $mig$
DECLARE r record; def text;
BEGIN
  FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname IN ('public','private')
             AND p.prosrc ~ 'public\.(has_active_role|is_admin|force_enhanced_risk)\s*\(' LOOP
    def := pg_get_functiondef(r.oid);
    def := regexp_replace(def, 'public\.(has_active_role|is_admin|force_enhanced_risk)(\s*\()', 'private.\1\2', 'g');
    EXECUTE def;
  END LOOP;
END $mig$;

-- 3. Harden every function in private.
DO $mig$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS f FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'private' LOOP
    EXECUTE format('ALTER FUNCTION %s SECURITY DEFINER SET search_path = %L', r.f, '');
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.f);
  END LOOP;
END $mig$;

-- 4. Role helpers (no recursion: definer reads profiles without RLS).
CREATE FUNCTION private.current_user_role() RETURNS public.user_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.role FROM public.profiles p WHERE p.id = auth.uid() AND p.active
$$;
CREATE FUNCTION private.role_in(p_roles public.user_role[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(private.current_user_role() = ANY (p_roles), false)
$$;
CREATE FUNCTION private.my_desks() RETURNS public.editorial_desk[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(array_agg(d.desk), '{}') FROM public.profile_desks d
  WHERE d.profile_id = auth.uid() AND d.active AND d.starts_at <= current_date
    AND (d.ends_at IS NULL OR d.ends_at >= current_date)
    AND private.current_user_role() IS NOT NULL
$$;
CREATE FUNCTION private.is_my_author(p_author uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.authors a WHERE a.id = p_author AND a.profile_id = auth.uid() AND a.active)
$$;

-- Row-level edit rule for articles, evaluated on column values (works for USING and WITH CHECK).
CREATE FUNCTION private.article_row_editable(p_nature public.article_nature, p_state public.article_state,
  p_author uuid, p_created_by uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE private.current_user_role()
    WHEN 'admin' THEN true
    WHEN 'editor' THEN true
    WHEN 'author' THEN p_nature = 'editorial' AND p_state IN ('draft','pending_verification','in_review')
                       AND private.is_my_author(p_author)
    WHEN 'translator' THEN p_nature = 'editorial' AND p_state IN ('draft','pending_translation')
                       AND p_created_by = auth.uid()
    WHEN 'commercial' THEN p_nature = 'partner' AND p_state IN ('draft','pending_verification','in_review')
                       AND p_created_by = auth.uid()
    ELSE false END
$$;
CREATE FUNCTION private.can_edit_article(p_article uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT private.article_row_editable(a.nature, a.state, a.author_id, a.created_by)
                   FROM public.articles a WHERE a.id = p_article), false)
$$;
CREATE FUNCTION private.article_row_readable(p_nature public.article_nature, p_state public.article_state,
  p_author uuid, p_created_by uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE private.current_user_role()
    WHEN 'admin' THEN true WHEN 'editor' THEN true WHEN 'reviewer' THEN true
    WHEN 'author' THEN private.is_my_author(p_author)
    WHEN 'translator' THEN p_nature = 'editorial'
         AND (p_state IN ('pending_translation','in_review','published','corrected') OR p_created_by = auth.uid())
    WHEN 'commercial' THEN p_nature = 'partner' AND p_created_by = auth.uid()
    ELSE false END
$$;
CREATE FUNCTION private.can_read_article(p_article uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT private.article_row_readable(a.nature, a.state, a.author_id, a.created_by)
                   FROM public.articles a WHERE a.id = p_article), false)
$$;

-- 5. Publication predicates (used by anon RLS policies and public views).
CREATE FUNCTION private.article_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.articles a WHERE a.id = p AND a.state IN ('published','corrected')) $$;
CREATE FUNCTION private.company_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.companies c WHERE c.id = p AND c.is_public) $$;
CREATE FUNCTION private.person_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.people x WHERE x.id = p AND x.is_public) AND public.person_public_eligible(p) $$;
CREATE FUNCTION private.topic_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.topics t WHERE t.id = p AND t.active AND t.is_public) $$;
CREATE FUNCTION private.author_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.authors a WHERE a.id = p AND a.active AND a.is_public) $$;
CREATE FUNCTION private.edition_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ranking_editions e WHERE e.id = p AND e.state = 'published') $$;
CREATE FUNCTION private.entry_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ranking_entries r JOIN public.ranking_editions e ON e.id = r.edition_id
                 WHERE r.id = p AND e.state = 'published') $$;
CREATE FUNCTION private.snapshot_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ranking_entry_metrics m JOIN public.ranking_entries r ON r.id = m.entry_id
                 JOIN public.ranking_editions e ON e.id = r.edition_id
                 WHERE m.metric_snapshot_id = p AND e.state = 'published') $$;
CREATE FUNCTION private.methodology_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ranking_editions e WHERE e.methodology_id = p AND e.state = 'published') $$;
CREATE FUNCTION private.metric_public(p text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.metric_snapshots s JOIN public.ranking_entry_metrics m ON m.metric_snapshot_id = s.id
                 JOIN public.ranking_entries r ON r.id = m.entry_id JOIN public.ranking_editions e ON e.id = r.edition_id
                 WHERE s.metric_key = p AND e.state = 'published') $$;
CREATE FUNCTION private.glossary_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.glossary_terms g WHERE g.id = p AND g.is_public AND g.workflow_state IN ('published','corrected')) $$;

-- Evidence: a fact is public only on a public company and only when evidence satisfies the field's policy.
CREATE FUNCTION private.fact_value_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.company_fact_values v JOIN public.companies c ON c.id = v.company_id
                 WHERE v.id = p AND v.is_current AND c.is_public
                   AND public.company_fact_has_evidence(v.company_id, v.field_key)) $$;
CREATE FUNCTION private.fact_source_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.company_fact_sources cfs
                 JOIN public.companies c ON c.id = cfs.company_id
                 JOIN public.company_fact_fields f ON f.key = cfs.field_key
                 LEFT JOIN public.company_fact_values v ON v.id = cfs.fact_value_id
                 WHERE cfs.id = p AND c.is_public AND f.active
                   AND ((cfs.fact_value_id IS NULL AND f.storage = 'core_column') OR v.is_current)
                   AND public.source_satisfies_policy(cfs.source_id, cfs.company_id, f.evidence_policy)) $$;
-- Evidenced value of a core or dynamic fact on a public company; NULL otherwise.
CREATE FUNCTION private.company_fact_public_value(p_company uuid, p_key text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN private.company_public(p_company) THEN public.company_fact_evidenced_value(p_company, p_key) END $$;
CREATE FUNCTION private.company_slug_public(p uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT c.slug FROM public.companies c WHERE c.id = p AND c.is_public $$;

CREATE FUNCTION private.source_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.article_sources x JOIN public.articles a ON a.id = x.article_id
                 WHERE x.source_id = p AND a.state IN ('published','corrected') AND x.role IN ('primary','attribution'))
      OR EXISTS (SELECT 1 FROM public.articles a WHERE a.primary_source_id = p AND a.state IN ('published','corrected'))
      OR EXISTS (SELECT 1 FROM public.company_fact_sources cfs WHERE cfs.source_id = p AND private.fact_source_public(cfs.id))
      OR EXISTS (SELECT 1 FROM public.company_markets m JOIN public.companies c ON c.id = m.company_id
                 WHERE m.source_id = p AND c.is_public)
      OR EXISTS (SELECT 1 FROM public.company_people cp JOIN public.companies c ON c.id = cp.company_id
                 WHERE cp.source_id = p AND c.is_public AND private.person_public(cp.person_id))
      OR EXISTS (SELECT 1 FROM public.ranking_entry_sources rs WHERE rs.source_id = p AND private.entry_public(rs.entry_id))
      OR EXISTS (SELECT 1 FROM public.metric_snapshots s WHERE s.source_id = p AND private.snapshot_public(s.id)) $$;

CREATE FUNCTION private.media_public(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.articles a WHERE a.featured_image_id = p AND a.state IN ('published','corrected'))
      OR EXISTS (SELECT 1 FROM public.topics t WHERE t.fallback_image_id = p AND t.active AND t.is_public)
      OR EXISTS (SELECT 1 FROM public.editorial_settings s WHERE s.default_article_image_id = p) $$;

-- 6. Execution grants: only what RLS policies, views and invoker triggers need.
GRANT EXECUTE ON FUNCTION private.current_user_role(), private.role_in(public.user_role[]), private.my_desks(),
  private.is_my_author(uuid), private.article_row_editable(public.article_nature, public.article_state, uuid, uuid),
  private.can_edit_article(uuid), private.article_row_readable(public.article_nature, public.article_state, uuid, uuid),
  private.can_read_article(uuid), private.is_admin(uuid), private.has_active_role(uuid, public.user_role[]),
  private.force_enhanced_risk(uuid, text),
  private.ensure_my_profile(text),
  private.review_confirm_official_source(uuid, text, text, text, text[], boolean, text, text),
  private.convert_signal_to_article(uuid, uuid, public.source_role)
  TO authenticated;
GRANT EXECUTE ON FUNCTION private.article_public(uuid), private.company_public(uuid), private.person_public(uuid),
  private.topic_public(uuid), private.author_public(uuid), private.edition_public(uuid), private.entry_public(uuid),
  private.snapshot_public(uuid), private.methodology_public(uuid), private.metric_public(text),
  private.glossary_public(uuid), private.fact_value_public(uuid), private.fact_source_public(uuid),
  private.company_fact_public_value(uuid, text), private.company_slug_public(uuid),
  private.source_public(uuid), private.media_public(uuid)
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION private.publish_due_articles(integer), private.refresh_watch_next_due() TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO service_role;

-- 7. Thin SECURITY INVOKER entry points in public (no privilege of their own).
CREATE FUNCTION public.ensure_my_profile(p_full_name text DEFAULT NULL) RETURNS public.profiles
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.ensure_my_profile(p_full_name) $$;
CREATE FUNCTION public.review_confirm_official_source(p_company_id uuid, p_url text, p_publication_name text,
  p_source_language text, p_field_keys text[], p_root_supports_facts boolean DEFAULT false,
  p_source_title text DEFAULT NULL, p_note text DEFAULT NULL) RETURNS uuid
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.review_confirm_official_source(p_company_id, p_url, p_publication_name, p_source_language,
    p_field_keys, p_root_supports_facts, p_source_title, p_note) $$;
CREATE FUNCTION public.convert_signal_to_article(p_signal_id uuid, p_article_id uuid, p_role public.source_role DEFAULT NULL)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.convert_signal_to_article(p_signal_id, p_article_id, p_role) $$;
CREATE FUNCTION public.publish_due_articles(p_limit integer DEFAULT 100)
RETURNS TABLE(article_id uuid, published boolean, error text) LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT * FROM private.publish_due_articles(p_limit) $$;
CREATE FUNCTION public.refresh_watch_next_due() RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT private.refresh_watch_next_due() $$;
REVOKE ALL ON FUNCTION public.ensure_my_profile(text), public.review_confirm_official_source(uuid, text, text, text, text[], boolean, text, text),
  public.convert_signal_to_article(uuid, uuid, public.source_role), public.publish_due_articles(integer),
  public.refresh_watch_next_due() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_my_profile(text), public.review_confirm_official_source(uuid, text, text, text, text[], boolean, text, text),
  public.convert_signal_to_article(uuid, uuid, public.source_role) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.publish_due_articles(integer), public.refresh_watch_next_due() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.publish_due_articles(integer), public.refresh_watch_next_due() TO service_role;