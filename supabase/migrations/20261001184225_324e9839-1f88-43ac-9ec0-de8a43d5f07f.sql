CREATE OR REPLACE FUNCTION private.tg_media_pending_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  IF current_setting('app.media_confirm', true) = 'on' OR public.is_privileged_context() THEN RETURN NEW; END IF;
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