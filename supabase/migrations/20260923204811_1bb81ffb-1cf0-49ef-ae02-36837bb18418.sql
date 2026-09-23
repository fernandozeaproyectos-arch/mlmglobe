-- Minimal fixture table used to validate production server-side rendering.
-- Only one row is ever readable, and no client role may write.

CREATE TABLE public.render_test (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  title text NOT NULL,
  body text NOT NULL
);

-- Read-only Data API access for public roles; full access only for service_role.
GRANT SELECT ON public.render_test TO anon;
GRANT SELECT ON public.render_test TO authenticated;
GRANT ALL ON public.render_test TO service_role;

ALTER TABLE public.render_test ENABLE ROW LEVEL SECURITY;

-- Anonymous and ordinary authenticated users may read ONLY the 'ssr-check' row.
CREATE POLICY "render_test_public_read_ssr_check"
  ON public.render_test
  FOR SELECT
  TO anon, authenticated
  USING (slug = 'ssr-check');

-- No INSERT/UPDATE/DELETE policies exist, so writes are denied for anon and authenticated.

INSERT INTO public.render_test (slug, title, body)
VALUES ('ssr-check', 'SSR Check', 'This paragraph must appear in the raw HTML source.');