ALTER TABLE public.articles ADD COLUMN IF NOT EXISTS rss_policy text;
ALTER TABLE public.articles ADD CONSTRAINT articles_rss_policy_check CHECK (rss_policy IS NULL OR rss_policy = 'rss-portal-v1');
COMMENT ON COLUMN public.articles.rss_policy IS 'Service-role-only imported portal RSS provenance; does not mark content or image rights independently verified.';

CREATE OR REPLACE FUNCTION public.is_portal_rss_article(p_article uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT EXISTS (SELECT 1 FROM public.articles a WHERE a.id=p_article AND a.rss_policy='rss-portal-v1' AND a.nature='editorial' AND a.format='news');
$$;
REVOKE ALL ON FUNCTION public.is_portal_rss_article(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_portal_rss_article(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.guard_portal_rss_policy() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
 IF (TG_OP='INSERT' AND NEW.rss_policy IS NOT NULL) OR (TG_OP='UPDATE' AND NEW.rss_policy IS DISTINCT FROM OLD.rss_policy) THEN
  IF current_user NOT IN ('postgres','service_role','supabase_admin') AND coalesce(auth.role(),'') <> 'service_role' THEN
   RAISE EXCEPTION 'RSS policy is set only by the authenticated server pipeline';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER articles_portal_rss_policy BEFORE INSERT OR UPDATE OF rss_policy ON public.articles FOR EACH ROW EXECUTE FUNCTION private.guard_portal_rss_policy();
REVOKE ALL ON FUNCTION private.guard_portal_rss_policy() FROM PUBLIC, anon, authenticated;

-- Replace only the three old originality checks and the missing-photo requirement for server-marked portal news.
-- Every source, enhanced-risk, HTML, publication-state and provided-image check remains in place.
DO $migration$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.article_publication_blockers(uuid)'::regprocedure) INTO definition;
 definition := replace(definition, 'ELSIF NOT public.article_fallback_image_resolves(p_article_id) THEN', 'ELSIF NOT public.is_portal_rss_article(p_article_id) AND NOT public.article_fallback_image_resolves(p_article_id) THEN');
 definition := replace(definition, 'IF EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id' || chr(10) || '             WHERE x.article_id = p_article_id AND s.tier = ''tier_d''' || chr(10) || '               AND public.normalize_headline(s.source_title) = public.normalize_headline(a.title)) THEN', 'IF NOT public.is_portal_rss_article(p_article_id) AND EXISTS (SELECT 1 FROM public.article_sources x JOIN public.sources s ON s.id = x.source_id WHERE x.article_id = p_article_id AND s.tier = ''tier_d'' AND public.normalize_headline(s.source_title) = public.normalize_headline(a.title)) THEN');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.tg_article_sources_attach()'::regprocedure) INTO definition;
 definition := replace(definition, 'IF public.normalize_headline(s.source_title) = public.normalize_headline(t) THEN', 'IF NOT public.is_portal_rss_article(NEW.article_id) AND public.normalize_headline(s.source_title) = public.normalize_headline(t) THEN');
 EXECUTE definition;
 SELECT pg_get_functiondef('public.tg_articles_write()'::regprocedure) INTO definition;
 definition := replace(definition, 'IF NEW.title <> OLD.title AND EXISTS (', 'IF NOT public.is_portal_rss_article(NEW.id) AND NEW.title <> OLD.title AND EXISTS (');
 EXECUTE definition;
 SELECT pg_get_functiondef('private.guard_real_news_cover()'::regprocedure) INTO definition;
 definition := replace(definition, 'SELECT * INTO m FROM public.media_assets WHERE id = NEW.featured_image_id;', 'IF NEW.featured_image_id IS NULL AND public.is_portal_rss_article(NEW.id) THEN RETURN NEW; END IF; SELECT * INTO m FROM public.media_assets WHERE id = NEW.featured_image_id;');
 EXECUTE definition;
END $migration$;

CREATE OR REPLACE FUNCTION public.portal_rss_create_draft(p_signal uuid,p_language text,p_title text,p_body text,p_source_body text,p_source_date timestamptz DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE sig public.watch_signals; w public.watchlist_items; a uuid; src uuid; author uuid; topic uuid; slug text;
BEGIN
 SELECT * INTO sig FROM public.watch_signals WHERE id=p_signal FOR UPDATE;
 IF NOT FOUND OR sig.status <> 'new' OR sig.article_id IS NOT NULL OR sig.draft_generated_at IS NOT NULL THEN RETURN NULL; END IF;
 SELECT * INTO w FROM public.watchlist_items WHERE id=sig.watchlist_item_id;
 IF w.status <> 'active' OR w.verification_status <> 'verified' OR w.feed_url IS NULL OR w.requires_credentials OR w.requires_subscription OR w.blocks_automation THEN RAISE EXCEPTION 'Source is not approved for automatic RSS'; END IF;
 IF p_language NOT IN ('en','es','pt') OR btrim(p_source_body)='' OR btrim(p_body)='' OR length(p_title)>200 THEN RAISE EXCEPTION 'Missing valid RSS content'; END IF;
 IF sig.requires_legal_review OR w.kind IN ('regulator','court') THEN RAISE EXCEPTION 'Sensitive source or signal needs review'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.source_evidence e WHERE e.signal_id=p_signal AND e.content_format='feed' AND e.extraction_status='ok' AND e.headings @> '[{"policy":"rss-portal-v1"}]'::jsonb AND e.body_text=p_source_body AND e.title=p_title) THEN RAISE EXCEPTION 'Content does not match the saved feed entry'; END IF;
 IF EXISTS(SELECT 1 FROM public.articles ar LEFT JOIN public.sources s ON s.id=ar.primary_source_id WHERE public.normalize_headline(ar.title)=public.normalize_headline(p_title) OR s.url=sig.url) THEN RETURN NULL; END IF;
 SELECT id INTO author FROM public.authors WHERE slug='mlm-globe-editorial' AND active;
 IF author IS NULL THEN RAISE EXCEPTION 'Editorial author unavailable'; END IF;
 a:=gen_random_uuid();
 slug:=left(trim(both '-' from regexp_replace(lower(p_title),'[^a-z0-9]+','-','g')),90)||'-'||left(a::text,8);
 INSERT INTO public.articles(id,article_language,title,slug,dek,body_html,format,nature,state,author_id,seo_title,seo_description,rss_policy)
 VALUES(a,p_language::public.article_language,p_title,slug,left(p_source_body,380),p_body,'news','editorial','draft',author,left(p_title,70),left(p_source_body,170),'rss-portal-v1');
 UPDATE public.watch_signals SET article_id=a,draft_generated_at=now() WHERE id=p_signal;
 INSERT INTO public.sources(url,normalized_hostname,publication_name,source_title,source_type,tier,published_date,source_language,verification_status,verified_by,verified_at,internal_notes)
 VALUES(sig.url,public.normalize_hostname(sig.url),w.label,p_title,coalesce(w.source_type_on_conversion,CASE WHEN w.kind='company_newsroom' THEN 'newsroom'::public.source_type ELSE 'media'::public.source_type END),w.tier,p_source_date::date,p_language::public.article_language,'verified',w.verified_by,w.verified_at,'RSS portal: approval inherited from the existing source record, not a separate human verification of this item.') RETURNING id INTO src;
 PERFORM public.set_article_primary_source(a,src);
 IF sig.company_id IS NOT NULL THEN INSERT INTO public.article_companies(article_id,company_id,response_required) VALUES(a,sig.company_id,false) ON CONFLICT DO NOTHING; END IF;
 IF sig.country_id IS NOT NULL THEN INSERT INTO public.article_countries(article_id,country_id) VALUES(a,sig.country_id) ON CONFLICT DO NOTHING; END IF;
 SELECT id INTO topic FROM public.topics WHERE slug_en='company-news' AND active AND is_public LIMIT 1;
 IF topic IS NOT NULL THEN INSERT INTO public.article_topics(article_id,topic_id) VALUES(a,topic) ON CONFLICT DO NOTHING; END IF;
 RETURN a;
END $$;
REVOKE ALL ON FUNCTION public.portal_rss_create_draft(uuid,text,text,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.portal_rss_create_draft(uuid,text,text,text,text,timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.portal_rss_publish(p_article uuid) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE a public.articles; b text[]; source_date timestamptz;
BEGIN
 SELECT * INTO a FROM public.articles WHERE id=p_article FOR UPDATE;
 IF NOT FOUND OR NOT public.is_portal_rss_article(p_article) THEN RAISE EXCEPTION 'Not a portal RSS article'; END IF;
 IF a.state='published' THEN RETURN true; END IF;
 IF a.state NOT IN ('draft','in_review') OR a.editorial_risk<>'routine' THEN RETURN false; END IF;
 b:=public.article_publication_blockers(p_article);
 IF cardinality(b)>0 THEN RETURN false; END IF;
 SELECT e.published_at INTO source_date FROM public.source_evidence e JOIN public.watch_signals w ON w.id=e.signal_id WHERE w.article_id=p_article AND e.content_format='feed' AND e.headings @> '[{"policy":"rss-portal-v1"}]'::jsonb LIMIT 1;
 UPDATE public.articles SET state='in_review' WHERE id=p_article AND state='draft';
 UPDATE public.articles SET state='published',published_at=CASE WHEN source_date IS NOT NULL AND source_date<=now() THEN source_date ELSE now() END WHERE id=p_article;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.portal_rss_publish(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.portal_rss_publish(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.portal_rss_localize(p_article uuid,p_language text,p_title text,p_body text) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE original public.articles; target uuid; topic uuid;
BEGIN
 SELECT * INTO original FROM public.articles WHERE id=p_article FOR UPDATE;
 IF NOT FOUND OR NOT public.is_portal_rss_article(p_article) OR original.state<>'published' OR original.article_language<>'en' OR p_language NOT IN ('es','pt') OR p_body=original.body_html OR btrim(p_body)='' THEN RAISE EXCEPTION 'Invalid localized RSS content'; END IF;
 SELECT a.id INTO target FROM public.translations t JOIN public.articles a ON a.id=t.target_article_id WHERE t.source_article_id=p_article AND a.article_language=p_language::public.article_language LIMIT 1;
 IF target IS NOT NULL THEN RETURN target; END IF;
 target:=gen_random_uuid();
 INSERT INTO public.articles(id,article_language,title,slug,body_html,format,nature,state,author_id,featured_image_id,seo_title,seo_description,rss_policy)
 VALUES(target,p_language::public.article_language,p_title,left(trim(both '-' from regexp_replace(lower(p_title),'[^a-z0-9]+','-','g')),90)||'-'||left(target::text,8),p_body,'news','editorial','draft',original.author_id,original.featured_image_id,left(p_title,70),left(p_title,170),'rss-portal-v1');
 INSERT INTO public.translations(source_article_id,target_article_id) VALUES(p_article,target);
 PERFORM public.set_article_primary_source(target,original.primary_source_id);
 INSERT INTO public.article_companies(article_id,company_id,response_required) SELECT target,company_id,false FROM public.article_companies WHERE article_id=p_article;
 INSERT INTO public.article_topics(article_id,topic_id) SELECT target,topic_id FROM public.article_topics WHERE article_id=p_article;
 INSERT INTO public.article_countries(article_id,country_id) SELECT target,country_id FROM public.article_countries WHERE article_id=p_article;
 IF cardinality(public.article_publication_blockers(target))=0 THEN
  UPDATE public.articles SET state='in_review' WHERE id=target;
  UPDATE public.articles SET state='published',published_at=original.published_at WHERE id=target;
 END IF;
 RETURN target;
END $$;
REVOKE ALL ON FUNCTION public.portal_rss_localize(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.portal_rss_localize(uuid,text,text,text) TO service_role;
