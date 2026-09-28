# Cover photo upload in the article editor + Portuguese edition

## 1. Cover photo section in the article editor
A new "Cover photo" box on the New / Edit article page:
- Upload a photo directly (reuses the existing media upload pipeline: original + resized web versions).
- Required fields shown next to the upload: alt text (in the article's language), credit/photographer, image source, rights status (owned, licensed, official press confirmed, rights not confirmed) and rights basis.
- Shows a preview of the current cover, with "Replace" and "Remove" buttons.
- Choosing an existing image from the library stays available.
- All existing image-rights rules stay: a photo marked "rights not confirmed" can be uploaded but will still block publication, with the reason shown.

## 2. Portuguese edition (native, not a translation)
- New "PT" language button next to EN / ES in the site header.
- Public site at `/pt/...` with Portuguese section addresses (e.g. `/pt/noticias`, `/pt/empresas`, `/pt/pessoas`, `/pt/mercados`, `/pt/sobre`, `/pt/contato`, `/pt/privacidade`).
- All interface text translated to Portuguese (menus, labels, dates, empty states, 404 page).
- Articles can be written with language "Portuguese" in the editor; Portuguese stories are original articles in their own right, listed on the Portuguese site, in the sitemap and in a Portuguese news feed.
- Search engine tags (hreflang, canonical, `pt` in the language alternates) cover the three languages; language switch only links to a twin that is really published.
- Image alt text gains a Portuguese field; glossary, topics and institutional pages gain Portuguese where they already have English/Spanish.
- Automatic drafting can also produce Portuguese drafts; the same safety checks apply.

## Not changed
Safety/publication rules, security, existing English and Spanish content, the FTC–Amway draft, companies, sources, design.

## Technical details
- Migration: add `pt` to `article_language` enum; add `alt_pt` to `media_assets`; add Portuguese columns where `_en/_es` pairs exist (topics, glossary, institutional pages, site settings); update `is_valid_bcp47`/translation and glossary language checks, `media_publication_problems` and public views to handle `pt`. GRANTs unchanged (no new tables).
- `src/lib/public/i18n.ts`: `LANGS` = en/es/pt, `SEGMENTS` and all strings get `pt`; `isLang` accepts `pt`.
- `Shell.tsx` language switcher, `seo.ts` hreflang, `sitemap[.]xml.ts`, `feeds.$file.ts` (`news-pt.xml`), `public.functions.ts` language filters.
- `ArticleEditor.tsx`: language option Portuguese; new `CoverPhoto` component reusing the upload logic extracted from `admin.media.tsx` into a shared helper, writing `featured_image_id`.
- Engine: `grounding.ts`/`engine.functions.ts` accept `pt`.
- Run engine tests and the block9 safeguard suite afterwards; build must pass.
