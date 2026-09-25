ALTER TABLE public.watchlist_items
  ADD COLUMN IF NOT EXISTS feed_url text,
  ADD COLUMN IF NOT EXISTS last_success_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS items_detected integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS consecutive_failures integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS content_hash text;

ALTER TABLE public.watch_signals
  ADD COLUMN IF NOT EXISTS fingerprint text,
  ADD COLUMN IF NOT EXISTS relevance_score integer,
  ADD COLUMN IF NOT EXISTS entity_suggestions jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS source_excerpt text,
  ADD COLUMN IF NOT EXISTS ingest_channel text NOT NULL DEFAULT 'manual' CHECK (ingest_channel IN ('manual','monitor','n8n')),
  ADD COLUMN IF NOT EXISTS draft_generated_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS watch_signals_fingerprint_uq ON public.watch_signals(fingerprint) WHERE fingerprint IS NOT NULL;

CREATE TABLE public.monitoring_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  watchlist_item_id uuid NOT NULL REFERENCES public.watchlist_items(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed','partially_completed')),
  attempt integer NOT NULL DEFAULT 1 CHECK (attempt BETWEEN 1 AND 3),
  items_found integer NOT NULL DEFAULT 0,
  new_items integer NOT NULL DEFAULT 0,
  duplicates integer NOT NULL DEFAULT 0,
  irrelevant_items integer NOT NULL DEFAULT 0,
  errors integer NOT NULL DEFAULT 0,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX monitoring_runs_one_running ON public.monitoring_runs(watchlist_item_id) WHERE status IN ('queued','running');
CREATE INDEX monitoring_runs_item_idx ON public.monitoring_runs(watchlist_item_id, started_at DESC);
GRANT SELECT ON public.monitoring_runs TO authenticated;
GRANT ALL ON public.monitoring_runs TO service_role;
ALTER TABLE public.monitoring_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY runs_read ON public.monitoring_runs FOR SELECT TO authenticated USING (private.role_in('{admin,editor,reviewer}'::public.user_role[]));

CREATE TABLE public.signal_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  signal_id uuid NOT NULL REFERENCES public.watch_signals(id) ON DELETE CASCADE,
  watchlist_item_id uuid REFERENCES public.watchlist_items(id) ON DELETE SET NULL,
  url text NOT NULL,
  headline text,
  observed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (signal_id, url)
);
GRANT SELECT ON public.signal_evidence TO authenticated;
GRANT ALL ON public.signal_evidence TO service_role;
ALTER TABLE public.signal_evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY evidence_read ON public.signal_evidence FOR SELECT TO authenticated USING (private.role_in('{admin,editor,reviewer,author}'::public.user_role[]));

-- Single-flight lease for the scheduled tick (private schema, not exposed).
CREATE TABLE private.monitor_lease (id boolean PRIMARY KEY DEFAULT true CHECK (id), holder uuid, expires_at timestamptz NOT NULL DEFAULT now());
INSERT INTO private.monitor_lease DEFAULT VALUES ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION public.acquire_monitor_lease(p_holder uuid, p_seconds integer DEFAULT 240)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE ok boolean;
BEGIN
  UPDATE private.monitor_lease SET holder = p_holder, expires_at = now() + make_interval(secs => LEAST(p_seconds, 600))
  WHERE id AND (expires_at < now() OR holder = p_holder) RETURNING true INTO ok;
  -- stale runs older than 15 min are closed as failed (no silent hangs)
  UPDATE public.monitoring_runs SET status='failed', completed_at=now(), error_message=coalesce(error_message,'timed out')
  WHERE status IN ('queued','running') AND started_at < now() - interval '15 minutes';
  RETURN coalesce(ok,false);
END $$;
CREATE OR REPLACE FUNCTION public.release_monitor_lease(p_holder uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE private.monitor_lease SET expires_at = now() WHERE id AND holder = p_holder $$;
REVOKE ALL ON FUNCTION public.acquire_monitor_lease(uuid,integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_monitor_lease(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.acquire_monitor_lease(uuid,integer), public.release_monitor_lease(uuid) TO service_role;