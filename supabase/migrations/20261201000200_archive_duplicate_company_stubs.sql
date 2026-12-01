ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS canonical_company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.companies'::regclass AND conname='companies_canonical_reference') THEN
    ALTER TABLE public.companies ADD CONSTRAINT companies_canonical_reference CHECK (
      canonical_company_id IS NULL OR (canonical_company_id <> id AND external_id IS NULL AND NOT is_public)
    );
  END IF;
END $$;

-- These five private legacy stubs have the same legal name as their master
-- record and no dependent records other than historical feed discovery.
UPDATE public.companies AS stub
SET canonical_company_id = master.id
FROM (VALUES
  ('best-world-international', 'best-world', 31),
  ('lr-health-and-beauty', 'lr-health-beauty', 100),
  ('miki-corporation', 'miki', 551),
  ('nu-skin-enterprises', 'nu-skin', 928),
  ('plexus-worldwide', 'plexus', 124)
) AS pair(stub_slug, master_slug, master_id)
JOIN public.companies AS master ON master.slug = pair.master_slug AND master.external_id = pair.master_id
WHERE stub.slug = pair.stub_slug AND stub.external_id IS NULL AND NOT stub.is_public
  AND lower(btrim(stub.legal_name)) = lower(btrim(master.legal_name));

DO $$
DECLARE
  definition text;
  marker text := 'WHERE (h.next_attempt_at IS NULL OR h.next_attempt_at<=now())';
BEGIN
  SELECT pg_get_functiondef('public.company_feed_candidates(integer)'::regprocedure) INTO definition;
  IF position('c.canonical_company_id IS NULL' IN definition)>0 THEN RETURN; END IF;
  IF position(marker IN definition)=0 THEN
    RAISE EXCEPTION 'Unexpected company feed candidate implementation';
  END IF;
  EXECUTE replace(definition, marker, marker || ' AND c.canonical_company_id IS NULL');
END $$;
