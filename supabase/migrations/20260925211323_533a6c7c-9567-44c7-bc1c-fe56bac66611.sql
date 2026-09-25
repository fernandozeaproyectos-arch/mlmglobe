CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
UPDATE public.watchlist_items SET feed_url = 'https://www.ftc.gov/feeds/press-release.xml' WHERE source_key = 'us-ftc' AND feed_url IS NULL;