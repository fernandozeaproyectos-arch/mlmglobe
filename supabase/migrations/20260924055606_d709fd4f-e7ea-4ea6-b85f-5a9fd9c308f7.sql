-- 0010 Corrections surfaced by supabase/tests/block3_guards_test.sql

-- 1. Postgres regex uses \y (not \b, which is backspace) for word boundaries.
CREATE OR REPLACE FUNCTION public.is_safe_html(p text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p IS NULL OR NOT (
       p ~* '<\s*/?\s*(script|iframe|frame|frameset|object|embed|applet|base|form|input|button|meta|link|style|svg|math|template|noscript)\y'
    OR p ~* '<[^>]*[\s/"''`]on[a-z]+\s*='
    OR p ~* 'j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t\s*:'
    OR p ~* 'v\s*b\s*s\s*c\s*r\s*i\s*p\s*t\s*:'
    OR p ~* '(href|src|srcset|action|formaction|poster|background|xlink:href|data)\s*=\s*["'']?\s*(data|file|blob|filesystem)\s*:'
    OR p ~* '(href|src|srcset|action|poster|background)\s*=\s*["'']?[^"''>\s]*&#'
    OR p ~* 'expression\s*\('
    OR p ~* 'url\s*\(\s*["'']?\s*(javascript|vbscript|data)'
  )
$$;

-- 2. A null company on one side must not make independence unknown (NULL).
CREATE OR REPLACE FUNCTION public.sources_independent(p_a uuid, p_b uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(a.id <> b.id
     AND NOT coalesce(a.company_id = b.company_id, false)
     AND NOT (a.source_type IN ('official_site','newsroom','company_statement')
              AND b.source_type IN ('official_site','newsroom','company_statement')), false)
  FROM public.sources a, public.sources b WHERE a.id = p_a AND b.id = p_b
$$;

-- 3. text[] || 'literal' parses the literal as an array; use array_append.
DO $mig$
DECLARE fn text; def text;
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.article_publication_blockers(uuid)', 'public.ranking_edition_blockers(uuid)'] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    def := regexp_replace(def, 'b := b \|\| (''[a-z0-9_]+'')', 'b := array_append(b, \1::text)', 'g');
    IF def ~ 'b := b \|\| ''' THEN RAISE EXCEPTION 'unconverted append in %', fn; END IF;
    EXECUTE def;
  END LOOP;
END $mig$;