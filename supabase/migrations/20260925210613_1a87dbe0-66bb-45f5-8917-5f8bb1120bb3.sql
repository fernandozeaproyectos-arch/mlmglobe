CREATE OR REPLACE FUNCTION private.acquire_monitor_lease(p_holder uuid, p_seconds integer DEFAULT 240)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE ok boolean;
BEGIN
  UPDATE private.monitor_lease SET holder = p_holder, expires_at = now() + make_interval(secs => LEAST(p_seconds, 600))
  WHERE id AND (expires_at <= now() OR holder = p_holder) RETURNING true INTO ok;
  UPDATE public.monitoring_runs SET status='failed', completed_at=now(), error_message=coalesce(error_message,'timed out')
  WHERE status IN ('queued','running') AND started_at < now() - interval '15 minutes';
  RETURN coalesce(ok,false);
END $$;
CREATE OR REPLACE FUNCTION private.release_monitor_lease(p_holder uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE private.monitor_lease SET expires_at = now() - interval '1 second', holder = NULL WHERE id AND holder = p_holder $$;