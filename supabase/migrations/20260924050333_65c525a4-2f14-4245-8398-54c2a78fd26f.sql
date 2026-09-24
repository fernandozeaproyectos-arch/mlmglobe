-- 0008 Guard 21 ("raising risk needs no justification") and next_due_at maintenance fixes.
ALTER TABLE public.articles DROP CONSTRAINT articles_enhanced_reason;

CREATE OR REPLACE FUNCTION public.watch_next_due(p_status public.watch_status, p_verification public.source_verification_status,
  p_cadence public.watch_cadence, p_last_checked timestamptz, p_current timestamptz)
RETURNS timestamptz LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE
    WHEN p_status <> 'active' OR p_verification <> 'verified' OR p_cadence = 'ad_hoc' THEN NULL
    WHEN p_last_checked IS NULL THEN coalesce(p_current, now())          -- never checked: due now
    ELSE p_last_checked + public.watch_cadence_interval(p_cadence) END
$$;

CREATE OR REPLACE FUNCTION public.tg_watchlist_items_normalize()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.normalized_url := public.normalize_url(NEW.url);
  IF NEW.normalized_url IS NULL THEN RAISE EXCEPTION 'watchlist url must be an http(s) URL'; END IF;
  NEW.normalized_hostname := public.normalize_hostname(NEW.normalized_url);
  IF TG_OP = 'UPDATE' THEN
    IF NEW.source_key <> OLD.source_key THEN RAISE EXCEPTION 'source_key is the stable import key and cannot change'; END IF;
    IF NEW.normalized_url <> OLD.normalized_url AND NEW.verified_at IS NOT DISTINCT FROM OLD.verified_at THEN
      NEW.verification_status := 'unverified'; NEW.verified_by := NULL; NEW.verified_at := NULL;
      IF NEW.status = 'active' THEN NEW.status := 'paused'; END IF;
    END IF;
  END IF;
  NEW.next_due_at := public.watch_next_due(NEW.status, NEW.verification_status, NEW.cadence, NEW.last_checked_at,
                       CASE WHEN TG_OP = 'UPDATE' THEN OLD.next_due_at END);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.refresh_watch_next_due()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  UPDATE public.watchlist_items w SET cadence = w.cadence
   WHERE (w.next_due_at IS NULL) <> (public.watch_next_due(w.status, w.verification_status, w.cadence, w.last_checked_at, w.next_due_at) IS NULL)
      OR (w.last_checked_at IS NOT NULL AND w.next_due_at IS DISTINCT FROM
          public.watch_next_due(w.status, w.verification_status, w.cadence, w.last_checked_at, w.next_due_at));
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.refresh_watch_next_due() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_watch_next_due() TO service_role;