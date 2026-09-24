-- 0009 Safe, short-circuiting value-type validation for dynamic company facts.
CREATE OR REPLACE FUNCTION public.fact_value_matches_type(p_value jsonb, p_type public.company_fact_value_type)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE t text := jsonb_typeof(p_value); s text;
BEGIN
  IF p_value IS NULL OR t = 'null' THEN RETURN false; END IF;
  IF t = 'string' THEN s := p_value #>> '{}'; END IF;
  IF p_type = 'json' THEN RETURN true; END IF;
  IF p_type = 'boolean' THEN RETURN t = 'boolean'; END IF;
  IF p_type IN ('integer','numeric') THEN
    IF t <> 'number' THEN RETURN false; END IF;
    IF p_type = 'numeric' THEN RETURN true; END IF;
    RETURN (p_value::text)::numeric = trunc((p_value::text)::numeric);
  END IF;
  IF t <> 'string' THEN RETURN false; END IF;
  IF p_type = 'text' THEN RETURN btrim(s) <> ''; END IF;
  IF p_type = 'url' THEN RETURN public.is_http_url(s); END IF;
  IF p_type = 'country' THEN RETURN EXISTS (SELECT 1 FROM public.countries WHERE iso_code = s); END IF;
  IF p_type = 'date' THEN
    IF s !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN false; END IF;
    BEGIN PERFORM s::date; RETURN true; EXCEPTION WHEN others THEN RETURN false; END;
  END IF;
  IF p_type = 'company' THEN
    IF s !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
    RETURN EXISTS (SELECT 1 FROM public.companies WHERE id = s::uuid);
  END IF;
  RETURN false;
END $$;