-- Truncating a normalized headline can leave a trailing dash, creating an invalid
-- double dash before the UUID suffix. Preserve titles and only repair new slugs.
DO $$
DECLARE definition text; previous text; replacement text;
BEGIN
  definition:=pg_get_functiondef('public.portal_rss_create_draft(uuid,text,text,text,text,timestamp with time zone)'::regprocedure);
  previous:=$old$slug:=left(trim(both '-' from regexp_replace(lower(p_title),'[^a-z0-9]+','-','g')),90)||'-'||left(a::text,8);$old$;
  replacement:=$new$slug:=coalesce(nullif(trim(both '-' from left(regexp_replace(lower(p_title),'[^a-z0-9]+','-','g'),90)),''),'news')||'-'||left(a::text,8);$new$;
  IF position(previous IN definition)>0 THEN EXECUTE replace(definition,previous,replacement);
  ELSIF position(replacement IN definition)=0 THEN RAISE EXCEPTION 'Unexpected RSS slug implementation; no changes made';
  END IF;
END $$;
