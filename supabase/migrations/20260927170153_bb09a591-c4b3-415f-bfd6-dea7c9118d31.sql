ALTER TABLE public.article_responses
  ADD COLUMN origin text NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual','automatic')),
  ADD COLUMN searched_locations text[];
ALTER TABLE public.article_verifications
  ADD COLUMN origin text NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual','automatic'));

CREATE OR REPLACE FUNCTION private.tg_article_responses_workflow() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_risk public.editorial_risk; v_role public.user_role := private.current_user_role();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.origin = 'automatic' THEN
      IF NOT public.is_privileged_context() THEN
        RAISE EXCEPTION 'automatic response records can only be written by the server editorial engine' USING ERRCODE = '42501';
      END IF;
      IF NEW.response_status = 'received' THEN
        IF NEW.source_id IS NULL OR btrim(coalesce(NEW.response_text,'')) = '' THEN
          RAISE EXCEPTION 'an automatic public response needs the statement text and its source';
        END IF;
        NEW.received_at := coalesce(NEW.received_at, now());
      ELSIF NEW.response_status = 'no_response' THEN
        IF coalesce(cardinality(NEW.searched_locations), 0) = 0 THEN
          RAISE EXCEPTION 'an automatic "no public response found" record must list the places searched';
        END IF;
        NEW.response_text := NULL; NEW.received_at := NULL;
      ELSE
        RAISE EXCEPTION 'automatic response records may only be received or no_response';
      END IF;
      NEW.requested_at := coalesce(NEW.requested_at, now());
      NEW.contact_method := NULL; NEW.contact_name := NULL; NEW.contact_address := NULL;
      NEW.wait_override_reason := NULL; NEW.wait_override_by := NULL; NEW.wait_override_at := NULL;
      PERFORM private.log_event('AUTO_RESPONSE_CHECK', NEW.article_id, NULL, jsonb_build_object(
        'response_id', NEW.id, 'company_id', NEW.company_id, 'status', NEW.response_status, 'searched', NEW.searched_locations, 'source_id', NEW.source_id));
      RETURN NEW;
    END IF;
    IF NEW.response_status <> 'requested' THEN
      RAISE EXCEPTION 'a response record must start as requested; % requires a recorded request first', NEW.response_status;
    END IF;
    IF NEW.requested_at IS NULL THEN RAISE EXCEPTION 'requested_at is required when recording a response request'; END IF;
    IF NEW.requested_at > now() + interval '5 minutes' THEN RAISE EXCEPTION 'requested_at cannot be in the future'; END IF;
    NEW.received_at := NULL; NEW.wait_override_reason := NULL; NEW.wait_override_by := NULL; NEW.wait_override_at := NULL;
    NEW.searched_locations := NULL;
    PERFORM private.log_event('RESPONSE_REQUESTED', NEW.article_id, NULL, jsonb_build_object(
      'response_id', NEW.id, 'company_id', NEW.company_id, 'person_id', NEW.person_id, 'requested_at', NEW.requested_at, 'contact_method', NEW.contact_method));
    RETURN NEW;
  END IF;

  IF NEW.origin IS DISTINCT FROM OLD.origin THEN RAISE EXCEPTION 'response origin is immutable'; END IF;
  IF NEW.article_id <> OLD.article_id OR NEW.company_id IS DISTINCT FROM OLD.company_id OR NEW.person_id IS DISTINCT FROM OLD.person_id THEN
    RAISE EXCEPTION 'a response record cannot be moved to another article or subject';
  END IF;
  IF NEW.requested_at IS DISTINCT FROM OLD.requested_at THEN RAISE EXCEPTION 'requested_at is immutable once recorded'; END IF;

  IF NEW.response_status IS DISTINCT FROM OLD.response_status THEN
    IF NOT ((OLD.response_status = 'requested' AND NEW.response_status IN ('received','declined','no_response'))
         OR (OLD.response_status IN ('declined','no_response') AND NEW.response_status = 'received')) THEN
      RAISE EXCEPTION 'response transition % -> % is not allowed', OLD.response_status, NEW.response_status;
    END IF;
    IF NEW.response_status IN ('received','declined') THEN NEW.received_at := coalesce(NEW.received_at, now()); END IF;
    IF NEW.response_status = 'no_response' THEN
      NEW.received_at := NULL;
      SELECT a.editorial_risk INTO v_risk FROM public.articles a WHERE a.id = NEW.article_id;
      IF v_risk = 'enhanced' AND now() < OLD.requested_at + private.response_wait() THEN
        IF NEW.wait_override_reason IS NULL OR length(btrim(NEW.wait_override_reason)) < 15 THEN
          RAISE EXCEPTION 'no_response can be recorded only 48 hours after the request (requested %); an editor/admin override with a reason of at least 15 characters is required', OLD.requested_at;
        END IF;
        IF v_role IS NULL OR v_role NOT IN ('admin','editor') THEN
          RAISE EXCEPTION 'only an editor or admin may override the response waiting period';
        END IF;
        NEW.wait_override_reason := btrim(NEW.wait_override_reason);
        NEW.wait_override_by := auth.uid(); NEW.wait_override_at := now();
        PERFORM private.log_event('RESPONSE_WAIT_OVERRIDE', NEW.article_id, NULL, jsonb_build_object(
          'response_id', NEW.id, 'reason', NEW.wait_override_reason, 'requested_at', OLD.requested_at,
          'hours_elapsed', round(extract(epoch FROM now() - OLD.requested_at) / 3600, 2)));
      ELSE
        NEW.wait_override_reason := NULL; NEW.wait_override_by := NULL; NEW.wait_override_at := NULL;
      END IF;
    ELSE
      NEW.wait_override_reason := OLD.wait_override_reason; NEW.wait_override_by := OLD.wait_override_by; NEW.wait_override_at := OLD.wait_override_at;
    END IF;
    PERFORM private.log_event('RESPONSE_STATUS_CHANGED', NEW.article_id, NULL, jsonb_build_object(
      'response_id', NEW.id, 'from', OLD.response_status, 'to', NEW.response_status));
  ELSE
    NEW.wait_override_reason := OLD.wait_override_reason; NEW.wait_override_by := OLD.wait_override_by; NEW.wait_override_at := OLD.wait_override_at;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.engine_auto_verify(p_article uuid, p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE a public.articles; v uuid;
BEGIN
  IF NOT public.is_privileged_context() THEN
    RAISE EXCEPTION 'automatic verification can only be recorded by the server editorial engine' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO a FROM public.articles WHERE id = p_article FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'article not found'; END IF;
  IF a.state <> 'pending_verification' THEN RAISE EXCEPTION 'verification can be completed only while the article is in pending verification (current: %)', a.state; END IF;
  IF length(btrim(coalesce(p_notes, ''))) < 10 THEN RAISE EXCEPTION 'verification notes of at least 10 characters are required'; END IF;
  INSERT INTO public.article_verifications (article_id, outcome, notes, content_fingerprint, verified_by, origin)
  VALUES (a.id, 'completed', btrim(p_notes), public.content_fingerprint(a.title, a.dek, a.body_html, a.primary_source_id), NULL, 'automatic')
  RETURNING id INTO v;
  PERFORM private.log_event('VERIFICATION_COMPLETED', a.id, NULL, jsonb_build_object('verification_id', v, 'origin', 'automatic'));
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.engine_auto_verify(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.engine_auto_verify(uuid, text) TO service_role;