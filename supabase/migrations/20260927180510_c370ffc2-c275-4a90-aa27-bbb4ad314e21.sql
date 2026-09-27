DO $$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.articles WHERE id='99a9cbe3-069d-468f-950f-60a694617474';
  IF a.state <> 'draft' OR position('<h2>To verify before publication</h2>' in a.body_html)=0 THEN RAISE EXCEPTION 'unexpected article state'; END IF;
  INSERT INTO public.article_revisions(article_id,title,dek,body_html,seo_title,seo_description,slug,reason,created_by)
  VALUES (a.id,a.title,a.dek,a.body_html,a.seo_title,a.seo_description,a.slug,'Before removing resolved "To verify before publication" list (items are future events already described as pending in the text).',NULL);
  UPDATE public.articles SET body_html = substr(a.body_html,1,position('<h2>To verify before publication</h2>' in a.body_html)-1) WHERE id=a.id;
END $$;