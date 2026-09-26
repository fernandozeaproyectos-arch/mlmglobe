CREATE TABLE public.article_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL REFERENCES public.articles(id) ON DELETE CASCADE,
  title text NOT NULL,
  dek text,
  body_html text NOT NULL,
  seo_title text,
  seo_description text,
  slug text NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) >= 5),
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX article_revisions_article_idx ON public.article_revisions(article_id, created_at DESC);
GRANT SELECT, INSERT ON public.article_revisions TO authenticated;
GRANT ALL ON public.article_revisions TO service_role;
ALTER TABLE public.article_revisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Editorial roles read revisions" ON public.article_revisions FOR SELECT TO authenticated
  USING (private.current_user_role() IN ('admin','editor','reviewer','author'));
CREATE POLICY "Editors and admins save revisions" ON public.article_revisions FOR INSERT TO authenticated
  WITH CHECK (private.current_user_role() IN ('admin','editor') AND created_by = auth.uid());