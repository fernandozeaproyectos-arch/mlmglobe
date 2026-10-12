ALTER TABLE public.watchlist_items ADD COLUMN IF NOT EXISTS poll_interval_minutes integer CHECK (poll_interval_minutes IS NULL OR poll_interval_minutes BETWEEN 15 AND 1440);
CREATE OR REPLACE FUNCTION public.tg_watchlist_items_normalize()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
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
  -- Priority sources with a sub-daily interval: next check = last check + interval (or now if never checked).
  IF NEW.poll_interval_minutes IS NOT NULL AND NEW.next_due_at IS NOT NULL THEN
    NEW.next_due_at := COALESCE(NEW.last_checked_at, now()) + make_interval(mins => NEW.poll_interval_minutes) - interval '2 minutes';
    IF NEW.last_checked_at IS NULL THEN NEW.next_due_at := now(); END IF;
  END IF;
  RETURN NEW;
END $function$;
UPDATE public.watchlist_items SET poll_interval_minutes = 30, last_checked_at = COALESCE(last_checked_at, now()) - interval '1 hour' WHERE id = '02f9fadb-e03d-42dd-b226-67159309ebb3';