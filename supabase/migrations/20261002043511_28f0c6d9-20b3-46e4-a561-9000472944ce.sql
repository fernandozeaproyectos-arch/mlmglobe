DO $$ BEGIN
  EXECUTE replace(pg_get_functiondef('public.record_company_verification(jsonb)'::regprocedure),
    $r$outc := CASE WHEN passed AND cardinality(blk) = 0 THEN 'A' WHEN passed THEN 'B' ELSE coalesce(p->>'outcome', 'B') END;
  IF outc NOT IN ('B','C') AND NOT passed THEN outc := 'B'; END IF;$r$,
    $r$outc := CASE WHEN cardinality(blk) = 0 THEN 'A' WHEN passed THEN 'B' WHEN p->>'outcome' = 'C' THEN 'C' ELSE 'B' END;$r$);
END $$;
REVOKE ALL ON FUNCTION public.record_company_verification(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_company_verification(jsonb) TO service_role;