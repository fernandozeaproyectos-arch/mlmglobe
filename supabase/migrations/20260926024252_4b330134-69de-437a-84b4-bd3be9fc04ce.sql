ALTER FUNCTION public.media_publication_problems(uuid, public.article_language, text) SET SCHEMA private;
ALTER FUNCTION public.article_verification_state(uuid) SET SCHEMA private;
ALTER FUNCTION public.complete_article_verification(uuid, text) SET SCHEMA private;
ALTER FUNCTION public.fail_article_verification(uuid, text) SET SCHEMA private;
ALTER FUNCTION public.record_article_regeneration(uuid, uuid, jsonb) SET SCHEMA private;

CREATE FUNCTION public.media_publication_problems(p_media uuid, p_lang public.article_language, p_alt_override text DEFAULT NULL)
RETURNS text[] LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$ SELECT private.media_publication_problems(p_media, p_lang, p_alt_override) $$;
CREATE FUNCTION public.article_verification_state(p_article uuid)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$ SELECT private.article_verification_state(p_article) $$;
CREATE FUNCTION public.complete_article_verification(p_article uuid, p_notes text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.complete_article_verification(p_article, p_notes) $$;
CREATE FUNCTION public.fail_article_verification(p_article uuid, p_reason text)
RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.fail_article_verification(p_article, p_reason) $$;
CREATE FUNCTION public.record_article_regeneration(p_article uuid, p_previous_revision uuid, p_details jsonb)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$ SELECT private.record_article_regeneration(p_article, p_previous_revision, p_details) $$;

REVOKE ALL ON FUNCTION public.media_publication_problems(uuid, public.article_language, text), public.article_verification_state(uuid),
  public.complete_article_verification(uuid, text), public.fail_article_verification(uuid, text), public.record_article_regeneration(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.media_publication_problems(uuid, public.article_language, text), public.article_verification_state(uuid),
  public.complete_article_verification(uuid, text), public.fail_article_verification(uuid, text), public.record_article_regeneration(uuid, uuid, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.media_publication_problems(uuid, public.article_language, text), private.article_verification_state(uuid),
  private.complete_article_verification(uuid, text), private.fail_article_verification(uuid, text), private.record_article_regeneration(uuid, uuid, jsonb) TO authenticated, service_role;