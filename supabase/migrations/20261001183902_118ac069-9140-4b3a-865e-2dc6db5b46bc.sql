ALTER TABLE public.media_assets
  ADD COLUMN rights_confirmed_by uuid REFERENCES public.profiles(id),
  ADD COLUMN rights_confirmed_at timestamptz,
  ADD COLUMN rights_confirmation_note text;

CREATE OR REPLACE FUNCTION private.tg_media_pending_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  IF current_setting('app.media_confirm', true) = 'on' OR private.is_privileged_context() THEN RETURN NEW; END IF;
  IF OLD.processing_status = 'image_processing_pending' AND (
       NEW.processing_status IS DISTINCT FROM OLD.processing_status OR NEW.rights_status IS DISTINCT FROM OLD.rights_status
    OR NEW.variants IS DISTINCT FROM OLD.variants OR NEW.storage_path IS DISTINCT FROM OLD.storage_path) THEN
    RAISE EXCEPTION 'pending photo can only be prepared with "Prepare image and confirm rights"';
  END IF;
  IF NEW.processing_status IS DISTINCT FROM OLD.processing_status
    OR NEW.rights_confirmed_by IS DISTINCT FROM OLD.rights_confirmed_by
    OR NEW.rights_confirmed_at IS DISTINCT FROM OLD.rights_confirmed_at
    OR NEW.rights_confirmation_note IS DISTINCT FROM OLD.rights_confirmation_note THEN
    RAISE EXCEPTION 'processing and rights-confirmation fields are managed by the confirmation action';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER media_pending_guard BEFORE UPDATE ON public.media_assets FOR EACH ROW EXECUTE FUNCTION private.tg_media_pending_guard();

CREATE OR REPLACE FUNCTION public.confirm_pending_media(p_media uuid, p_variants jsonb, p_width int, p_height int, p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE m public.media_assets; k text;
BEGIN
  IF NOT private.role_in('{admin}'::public.user_role[]) THEN RAISE EXCEPTION 'only admins can confirm photo rights'; END IF;
  SELECT * INTO m FROM public.media_assets WHERE id = p_media FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'photo not found'; END IF;
  IF m.processing_status <> 'image_processing_pending' THEN RAISE EXCEPTION 'photo is already prepared'; END IF;
  IF EXISTS (SELECT 1 FROM public.articles WHERE featured_image_id = p_media AND state <> 'draft') THEN RAISE EXCEPTION 'photo is used by a non-draft article'; END IF;
  IF length(btrim(coalesce(p_note,''))) < 15 THEN RAISE EXCEPTION 'confirmation note must be at least 15 characters'; END IF;
  FOREACH k IN ARRAY ARRAY['article','card','social'] LOOP
    IF p_variants->k->>'path' IS DISTINCT FROM p_media::text || '/' || k || '.webp' OR (p_variants->k->>'width')::int IS NULL OR (p_variants->k->>'height')::int IS NULL
      THEN RAISE EXCEPTION 'invalid size %', k; END IF;
    IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'media-variants' AND name = p_variants->k->>'path') THEN RAISE EXCEPTION 'size file % missing', k; END IF;
  END LOOP;
  IF (SELECT count(*) FROM jsonb_object_keys(p_variants)) <> 3 THEN RAISE EXCEPTION 'exactly three sizes required'; END IF;
  PERFORM set_config('app.media_confirm', 'on', true);
  UPDATE public.media_assets SET variants = p_variants, storage_path = p_variants->'article'->>'path', width = p_width, height = p_height,
    processing_status = 'ready', rights_status = 'licensed', rights_confirmed_by = auth.uid(), rights_confirmed_at = now(),
    rights_confirmation_note = btrim(p_note) WHERE id = p_media;
  PERFORM set_config('app.media_confirm', 'off', true);
END $$;
REVOKE ALL ON FUNCTION public.confirm_pending_media(uuid, jsonb, int, int, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.confirm_pending_media(uuid, jsonb, int, int, text) TO authenticated;