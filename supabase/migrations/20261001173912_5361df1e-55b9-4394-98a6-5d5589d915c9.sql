ALTER TABLE public.media_assets ADD COLUMN IF NOT EXISTS content_sha256 text CHECK (content_sha256 IS NULL OR content_sha256 ~ '^[0-9a-f]{64}$');
CREATE INDEX IF NOT EXISTS media_assets_content_sha256_idx ON public.media_assets(content_sha256);
CREATE INDEX IF NOT EXISTS media_assets_image_source_idx ON public.media_assets(image_source);