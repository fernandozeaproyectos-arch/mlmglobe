CREATE OR REPLACE FUNCTION private.social_cancel_for_article() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.title IS DISTINCT FROM OLD.title OR NEW.dek IS DISTINCT FROM OLD.dek OR NEW.slug IS DISTINCT FROM OLD.slug
     OR NEW.featured_image_id IS DISTINCT FROM OLD.featured_image_id OR NEW.state IS DISTINCT FROM OLD.state THEN
    DELETE FROM public.social_packages WHERE article_id = NEW.id AND status NOT IN ('posted','posting');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER social_cancel_on_article_change AFTER UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION private.social_cancel_for_article();

CREATE OR REPLACE FUNCTION private.social_cancel_for_media() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.variants IS DISTINCT FROM OLD.variants OR NEW.processing_status IS DISTINCT FROM OLD.processing_status THEN
    DELETE FROM public.social_packages sp USING public.articles a
     WHERE sp.article_id = a.id AND a.featured_image_id = NEW.id AND sp.status NOT IN ('posted','posting');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER social_cancel_on_media_change AFTER UPDATE ON public.media_assets
  FOR EACH ROW EXECUTE FUNCTION private.social_cancel_for_media();