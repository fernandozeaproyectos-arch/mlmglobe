CREATE TYPE public.evidence_kind AS ENUM ('discovery_excerpt','full_source','related_document');
CREATE TYPE public.evidence_authority AS ENUM ('primary','secondary','discovery_only');
CREATE TYPE public.extraction_status AS ENUM ('ok','partial','robots_blocked','login_required','paywalled','anti_bot','network_error','unsupported_format','parse_failed','too_large','not_attempted');

CREATE TABLE public.source_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  signal_id uuid NOT NULL REFERENCES public.watch_signals(id) ON DELETE CASCADE,
  watchlist_item_id uuid REFERENCES public.watchlist_items(id) ON DELETE SET NULL,
  parent_evidence_id uuid REFERENCES public.source_evidence(id) ON DELETE CASCADE,
  evidence_kind public.evidence_kind NOT NULL,
  authority public.evidence_authority NOT NULL,
  url text NOT NULL CHECK (public.is_http_url(url)),
  canonical_url text NOT NULL CHECK (public.is_http_url(canonical_url)),
  title text,
  publisher text,
  published_at timestamptz,
  source_updated_at timestamptz,
  source_type public.source_type,
  tier public.source_tier,
  content_format text NOT NULL DEFAULT 'html' CHECK (content_format IN ('html','pdf','feed')),
  body_text text CHECK (body_text IS NULL OR length(body_text) <= 300000),
  char_count integer GENERATED ALWAYS AS (coalesce(length(body_text),0)) STORED,
  headings jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(headings)='array'),
  quotes jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(quotes)='array'),
  links jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(links)='array'),
  content_hash text,
  extraction_status public.extraction_status NOT NULL,
  extraction_error text,
  retrieved_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((extraction_status IN ('ok','partial')) = (body_text IS NOT NULL AND content_hash IS NOT NULL)),
  CHECK ((evidence_kind = 'related_document') = (parent_evidence_id IS NOT NULL)),
  CHECK (evidence_kind <> 'discovery_excerpt' OR authority = 'discovery_only')
);
CREATE UNIQUE INDEX source_evidence_signal_kind_url ON public.source_evidence(signal_id, evidence_kind, canonical_url);
CREATE UNIQUE INDEX source_evidence_signal_hash ON public.source_evidence(signal_id, content_hash) WHERE content_hash IS NOT NULL;
CREATE INDEX source_evidence_parent ON public.source_evidence(parent_evidence_id);
CREATE INDEX source_evidence_item ON public.source_evidence(watchlist_item_id);

GRANT SELECT ON public.source_evidence TO authenticated;
GRANT ALL ON public.source_evidence TO service_role;
ALTER TABLE public.source_evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY source_evidence_read ON public.source_evidence FOR SELECT TO authenticated
  USING (private.role_in('{admin,editor,reviewer,author}'::public.user_role[]));
COMMENT ON TABLE public.source_evidence IS 'Private editorial evidence package per detection. Written only by the server (service role) after an editor/admin role check. Never public.';