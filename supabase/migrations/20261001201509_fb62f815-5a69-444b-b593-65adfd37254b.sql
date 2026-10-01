CREATE TABLE public.social_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL UNIQUE REFERENCES public.articles(id) ON DELETE CASCADE,
  caption text NOT NULL,
  hashtags text[] NOT NULL DEFAULT '{}',
  public_url text NOT NULL,
  feed_path text,
  story_path text,
  status text NOT NULL DEFAULT 'needs_images' CHECK (status IN ('needs_images','ready','approved','posting','posted','failed')),
  approved_by uuid REFERENCES public.profiles(id),
  approved_at timestamptz,
  ig_feed_id text UNIQUE,
  ig_story_id text UNIQUE,
  ig_permalink text,
  posted_at timestamptz,
  attempts int NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.social_packages TO authenticated;
GRANT ALL ON public.social_packages TO service_role;
ALTER TABLE public.social_packages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage social packages" ON public.social_packages FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.active AND p.role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.active AND p.role = 'admin'));

CREATE OR REPLACE FUNCTION public.tg_social_packages_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  -- Packages only exist for verified, published articles.
  IF NOT EXISTS (SELECT 1 FROM public.articles a WHERE a.id = NEW.article_id AND a.state = 'published') THEN
    RAISE EXCEPTION 'social package requires a published article';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'posted' AND NOT public.is_privileged_context() THEN
    RAISE EXCEPTION 'posted packages are locked';
  END IF;
  IF NEW.status = 'approved' AND (NEW.feed_path IS NULL OR NEW.story_path IS NULL OR NEW.approved_by IS NULL) THEN
    RAISE EXCEPTION 'approval requires both images and an approver';
  END IF;
  IF NEW.status IN ('posting','posted') AND NOT public.is_privileged_context() THEN
    RAISE EXCEPTION 'only the posting service can set this status';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER social_packages_guard BEFORE INSERT OR UPDATE ON public.social_packages
  FOR EACH ROW EXECUTE FUNCTION public.tg_social_packages_guard();

CREATE TABLE public.social_post_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id uuid REFERENCES public.social_packages(id) ON DELETE SET NULL,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.social_post_log TO authenticated;
GRANT ALL ON public.social_post_log TO service_role;
ALTER TABLE public.social_post_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins read social log" ON public.social_post_log FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.active AND p.role = 'admin'));

CREATE TABLE public.social_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  auto_post boolean NOT NULL DEFAULT false,
  paused boolean NOT NULL DEFAULT false,
  consecutive_failures int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.social_settings (id) VALUES (1);
GRANT SELECT, UPDATE ON public.social_settings TO authenticated;
GRANT ALL ON public.social_settings TO service_role;
ALTER TABLE public.social_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins manage social settings" ON public.social_settings FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.active AND p.role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.active AND p.role = 'admin'));