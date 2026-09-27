ALTER TABLE public.article_state_history DISABLE TRIGGER article_state_history_append_only;

DELETE FROM public.article_state_history
WHERE article_id = '0e8f76cd-abab-441c-a873-1d5c858c1706'::uuid;

DELETE FROM public.articles
WHERE id = '0e8f76cd-abab-441c-a873-1d5c858c1706'::uuid
  AND state = 'retired';

ALTER TABLE public.article_state_history ENABLE TRIGGER article_state_history_append_only;