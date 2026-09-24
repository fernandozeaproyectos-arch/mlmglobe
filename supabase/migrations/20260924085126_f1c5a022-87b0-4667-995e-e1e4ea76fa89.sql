-- 0015: anonymous policies must not reference columns anon cannot read.
-- Postgres checks column privileges for policy expressions, so policies that
-- read withheld flags (is_public, active, state, status, workflow_state) made
-- every security_invoker public view fail for anon. Evaluate those flags inside
-- private SECURITY DEFINER predicates instead; the flags themselves stay hidden.
CREATE OR REPLACE FUNCTION private.domain_public(p uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.company_domains d
                 WHERE d.id = p AND d.status = 'verified'::public.domain_status
                   AND private.company_public(d.company_id));
$$;
CREATE OR REPLACE FUNCTION private.fact_field_public(p text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.company_fact_fields f WHERE f.key = p AND f.active);
$$;
REVOKE EXECUTE ON FUNCTION private.domain_public(uuid), private.fact_field_public(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.domain_public(uuid), private.fact_field_public(text) TO anon, authenticated, service_role;

DROP POLICY anon_authors ON public.authors;
CREATE POLICY anon_authors ON public.authors FOR SELECT TO anon USING (private.author_public(id));
DROP POLICY anon_companies ON public.companies;
CREATE POLICY anon_companies ON public.companies FOR SELECT TO anon USING (private.company_public(id));
DROP POLICY anon_domains ON public.company_domains;
CREATE POLICY anon_domains ON public.company_domains FOR SELECT TO anon USING (private.domain_public(id));
DROP POLICY anon_fact_fields ON public.company_fact_fields;
CREATE POLICY anon_fact_fields ON public.company_fact_fields FOR SELECT TO anon USING (private.fact_field_public(key));
DROP POLICY anon_topics ON public.topics;
CREATE POLICY anon_topics ON public.topics FOR SELECT TO anon USING (private.topic_public(id));
DROP POLICY anon_glossary ON public.glossary_terms;
CREATE POLICY anon_glossary ON public.glossary_terms FOR SELECT TO anon USING (private.glossary_public(id));
DROP POLICY anon_editions ON public.ranking_editions;
CREATE POLICY anon_editions ON public.ranking_editions FOR SELECT TO anon USING (private.edition_public(id));