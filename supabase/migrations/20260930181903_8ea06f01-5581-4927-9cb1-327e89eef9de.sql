CREATE OR REPLACE FUNCTION public.evidence_url_key(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT rtrim(regexp_replace(regexp_replace(lower(btrim(p)), '^https?://', ''), '^www\.', ''), '/')
$$;
REVOKE ALL ON FUNCTION public.evidence_url_key(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evidence_url_key(text) TO service_role;
DO $m$ DECLARE d text; BEGIN
  d := pg_get_functiondef('public.import_company_evidence(uuid,text,uuid,jsonb,jsonb)'::regprocedure);
  d := replace(d, 'WHERE normalize_url(url) = normalize_url(s->>''url'') LIMIT 1', 'WHERE evidence_url_key(url) = evidence_url_key(s->>''url'') ORDER BY created_at LIMIT 1');
  IF position('evidence_url_key' in d) = 0 THEN RAISE EXCEPTION 'patch failed'; END IF;
  EXECUTE d;
END $m$;