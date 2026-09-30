ALTER TABLE public.companies ADD COLUMN external_id integer UNIQUE, ADD COLUMN import_batch_id uuid;

CREATE TABLE public.company_import_batches (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), file_name text NOT NULL, counts jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.company_import_records (company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE, batch_id uuid NOT NULL REFERENCES public.company_import_batches(id), canonical_id integer NOT NULL UNIQUE, match_type text NOT NULL, publication_eligibility text, needs_review boolean NOT NULL DEFAULT false, raw jsonb NOT NULL, conflicts jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.company_aliases (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE, alias_key text NOT NULL UNIQUE, alias_name text NOT NULL, alias_type text, former_record_id integer, resolution_note text, batch_id uuid REFERENCES public.company_import_batches(id), created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.company_sources (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE, source_key text NOT NULL UNIQUE, position integer, url text NOT NULL CHECK (url ~ '^https?://'), domain text, source_role text, source_quality text, batch_id uuid REFERENCES public.company_import_batches(id), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (company_id, url));

DO $$ DECLARE t text; BEGIN
FOREACH t IN ARRAY ARRAY['company_import_batches','company_import_records','company_aliases','company_sources'] LOOP
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (private.role_in(''{admin,editor,reviewer,author}''::user_role[]))', t||'_read', t);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (private.role_in(''{admin,editor}''::user_role[])) WITH CHECK (private.role_in(''{admin,editor}''::user_role[]))', t||'_write', t);
END LOOP; END $$;
CREATE INDEX ON public.company_sources(company_id);
CREATE INDEX ON public.company_aliases(company_id);