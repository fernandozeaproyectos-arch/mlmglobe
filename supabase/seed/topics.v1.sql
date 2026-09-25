-- Approved closed topic taxonomy, version 1. Idempotent: inserts only missing slugs.
INSERT INTO public.topics (name_en, name_es, slug_en, slug_es, active, is_public)
SELECT v.name_en, v.name_es, v.slug_en, v.slug_es, true, true
FROM (VALUES
  ('Company News', 'Noticias de empresas', 'company-news', 'noticias-de-empresas'),
  ('Expansion', 'Expansión', 'expansion', 'expansion'),
  ('Executive Moves', 'Movimientos ejecutivos', 'executive-moves', 'movimientos-ejecutivos'),
  ('Field Leadership', 'Liderazgo de campo', 'field-leadership', 'liderazgo-de-campo'),
  ('Regulation & Compliance', 'Regulación y cumplimiento', 'regulation-compliance', 'regulacion-y-cumplimiento'),
  ('Financial Results', 'Resultados financieros', 'financial-results', 'resultados-financieros'),
  ('Products & Innovation', 'Productos e innovación', 'products-innovation', 'productos-e-innovacion'),
  ('Technology', 'Tecnología', 'technology', 'tecnologia'),
  ('Events', 'Eventos', 'events', 'eventos'),
  ('Rankings & Data', 'Rankings y datos', 'rankings-data', 'rankings-y-datos')
) AS v(name_en, name_es, slug_en, slug_es)
WHERE NOT EXISTS (SELECT 1 FROM public.topics t WHERE t.slug_en = v.slug_en OR t.slug_es = v.slug_es);
