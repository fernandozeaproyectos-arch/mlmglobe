import { coverUrl } from "@/lib/public/seo";
import type { ReactNode } from "react";
import { fmtDate, path, t, type Lang } from "@/lib/public/i18n";
import isotype from "@/assets/mlm-isotype.png.asset.json";
import { articleSourceNames } from "@/lib/public/article-attribution";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Authorship is separate from the publications that supplied the facts. */
export function ArticleByline({ lang, authorName, authorSlug, sources }: { lang: Lang; authorName?: string | null; authorSlug?: string | null; sources: { publication_name?: string | null }[] }) {
  const names = articleSourceNames(sources);
  const editorial = authorSlug === "mlm-globe-editorial" || /^mlm\s*globe\b/i.test(authorName ?? "");
  const author = editorial ? "MLMGlobe" : authorName;
  const prefix = lang === "es" ? "Con información de" : lang === "pt" ? "Com informações de" : "With information from";
  const joined = new Intl.ListFormat(lang, { style: "long", type: "conjunction" }).format(names);
  return (
    <div>
      {author && <p className="text-sm font-semibold text-foreground">{t(lang).by} {authorSlug ? <a rel="author" className="text-brand hover:text-burgundy" href={path(lang, "authors", authorSlug)}>{author}</a> : author}</p>}
      {joined && <p className="mt-1 text-xs text-muted-foreground">{prefix} {joined}</p>}
    </div>
  );
}

/** Section/page masthead: burgundy eyebrow, large blue headline, supporting intro. */
export function PageHeader({ title, intro, kicker, aside, compact }: { title: string; intro?: string | null; kicker?: ReactNode; aside?: ReactNode; compact?: boolean }) {
  return (
    <header className={`relative border-b border-divider pt-2 ${compact ? "mb-5 pb-5" : "mb-10 pb-8"}`}>
      <span aria-hidden="true" className="absolute left-0 top-0 h-1 w-14 bg-burgundy" />
      <div className="flex flex-col gap-6 pt-6 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0 max-w-3xl">
          {kicker && <div className="eyebrow mb-3">{kicker}</div>}
          <h1 className="font-display text-3xl leading-[1.1] text-brand sm:text-5xl">{title}</h1>
          {intro && <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{intro}</p>}
        </div>
        {aside && <div className="shrink-0">{aside}</div>}
      </div>
    </header>
  );
}

export function SectionTitle({ children, href, more }: { children: ReactNode; href?: string; more?: string }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4 border-b-2 border-brand pb-2">
      <h2 className="text-sm font-bold uppercase tracking-[0.14em] text-brand">{children}</h2>
      {href && more && <a href={href} className="shrink-0 text-sm font-semibold text-burgundy hover:underline">{more}</a>}
    </div>
  );
}

export function PartnerLabel({ lang, sponsor }: { lang: Lang; sponsor?: string | null }) {
  return (
    <p className="inline-flex items-center gap-2 rounded-sm bg-partner px-2 py-1 text-xs font-bold uppercase tracking-[0.12em] text-partner-foreground">
      {t(lang).partner_content}{sponsor ? <span className="font-normal normal-case tracking-normal">· {sponsor}</span> : null}
    </p>
  );
}

function Meta({ lang, a }: { lang: Lang; a: any }) {
  const L = t(lang);
  return (
    <p className="mt-3 text-xs text-muted-foreground">
      {a.author_name ? <><span className="font-semibold text-foreground">{a.author_name}</span> · </> : ""}
      <time dateTime={a.published_at}>{fmtDate(a.published_at, lang)}</time>
      {L && null}
    </p>
  );
}

/** Editorial story unit. Sizes create hierarchy: lead (dominant), md (supporting), sm (secondary list). */
export function ArticleItem({ lang, a, size = "md", withImage = false, priority = false }: { lang: Lang; a: any; size?: "lg" | "md" | "sm"; withImage?: boolean; priority?: boolean }) {
  const L = t(lang);
  const fmt = L.formats_map[a.format as keyof typeof L.formats_map] ?? "";
  const href = path(lang, "news", a.slug);
  const img = withImage && a.image_path ? coverUrl(lang, a.slug, a.image_path) : null;
  if (size === "lg") {
    return (
      <article className="group">
        <a href={href} className="block overflow-hidden rounded-md bg-brand">
          <div className="relative flex aspect-[16/9] items-end p-6 sm:p-10">
            {img ? (
              <>
                <img src={img} alt={a.image_alt ?? ""} width={a.image_width ?? 1600} height={a.image_height ?? 900} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" className="absolute inset-0 h-full w-full object-cover" />
                <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-brand via-brand/60 to-transparent" />
              </>
            ) : (
              <img src={isotype.url} alt="" aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-64 w-64 opacity-10 invert brightness-0 sm:h-96 sm:w-96" />
            )}
            <span aria-hidden="true" className="absolute left-0 top-0 h-1.5 w-24 bg-burgundy" />
            <div className="relative min-w-0 max-w-2xl">
              {fmt && <p className="mb-3 inline-block rounded-sm bg-burgundy px-2 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-brand-foreground">{fmt}</p>}
              <h3 className="font-display text-2xl leading-tight text-brand-foreground group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4 sm:text-5xl">{a.title}</h3>
            </div>
          </div>
        </a>
        {a.dek && <p className="mt-4 max-w-3xl text-lg leading-relaxed text-foreground">{a.dek}</p>}
        <div className="flex items-center justify-between gap-4">
          <Meta lang={lang} a={a} />
          <a href={href} className="mt-3 text-sm font-semibold text-burgundy hover:underline">{L.read_more ?? "→"} →</a>
        </div>
      </article>
    );
  }
  const cls = size === "md" ? "text-2xl" : "text-lg";
  return (
    <article className="group min-w-0">
      {withImage && (
        <a href={href} className="mb-3 block aspect-[16/9] overflow-hidden rounded-sm bg-surface" tabIndex={-1} aria-hidden="true">
          {img && <img src={img} alt={a.image_alt ?? ""} width={a.image_width ?? 1600} height={a.image_height ?? 900} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform group-hover:scale-105" />}
        </a>
      )}
      {fmt && <p className="eyebrow">{fmt}</p>}
      <h3 className={`font-display mt-1.5 break-words leading-snug text-brand ${cls}`}>
        <a href={href} className="group-hover:text-burgundy">{a.title}</a>
      </h3>
      {size !== "sm" && a.dek && <p className="mt-2 text-base leading-relaxed text-muted-foreground">{a.dek}</p>}
      <Meta lang={lang} a={a} />
    </article>
  );
}

export function Pager({ lang, page, total, pageSize, hrefFor }: { lang: Lang; page: number; total: number; pageSize: number; hrefFor: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const L = t(lang);
  return (
    <nav aria-label={L.page} className="mt-12 flex items-center justify-between border-t border-divider pt-5 text-sm">
      {page > 1 ? <a rel="prev" href={hrefFor(page - 1)} className="btn-outline">← {L.prev}</a> : <span />}
      <span className="text-muted-foreground">{L.page} {page} / {pages}</span>
      {page < pages ? <a rel="next" href={hrefFor(page + 1)} className="btn-outline">{L.next} →</a> : <span />}
    </nav>
  );
}

/** Branded empty state. Never shows placeholder content — only an honest message and useful exits. */
export function EmptyState({ title, text, actions, eyebrow }: { title: string; text?: string | null; actions?: ReactNode; eyebrow?: string }) {
  return (
    <section className="relative overflow-hidden rounded-md border border-divider bg-surface px-6 py-12 sm:px-12 sm:py-16">
      <img src={isotype.url} alt="" aria-hidden="true" className="pointer-events-none absolute -bottom-16 -right-16 h-64 w-64 opacity-[0.07]" />
      <span aria-hidden="true" className="absolute left-0 top-0 h-full w-1 bg-burgundy" />
      <div className="relative max-w-2xl">
        {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
        <p className="font-display text-2xl leading-snug text-brand sm:text-3xl">{title}</p>
        {text && <p className="mt-3 text-base leading-relaxed text-muted-foreground">{text}</p>}
        {actions && <div className="mt-6 flex flex-wrap gap-3">{actions}</div>}
      </div>
    </section>
  );
}

export function Empty({ lang }: { lang: Lang }) {
  const L = t(lang);
  return (
    <EmptyState title={L.nothing_yet} text={L.empty_text}
      actions={<><a className="btn-brand" href={path(lang)}>{L.go_home}</a><a className="btn-outline" href={path(lang, "news")}>{L.news}</a></>} />
  );
}

export function Chip({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} className="chip">{children}</a>;
}

export function Initials({ name }: { name: string }) {
  const i = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand font-display text-lg text-brand-foreground">{i}</span>;
}

export function DefList({ rows }: { rows: [string, ReactNode][] }) {
  const r = rows.filter(([, v]) => v !== null && v !== undefined && v !== "");
  if (!r.length) return null;
  return (
    <dl className="divide-y divide-divider rounded-md border border-divider bg-card text-sm">
      {r.map(([k, v]) => (
        <div key={k} className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-3 sm:gap-4">
          <dt className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">{k}</dt><dd className="min-w-0 text-foreground sm:col-span-2">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SourceList({ items }: { items: { publication_name?: string; source_publication?: string; source_title?: string | null; title?: string | null; url?: string; source_url?: string; published_date?: string | null; archive_url?: string | null }[] }) {
  if (!items.length) return null;
  return (
    <ol className="space-y-3 text-sm">
      {items.map((s, i) => {
        const url = s.url ?? s.source_url;
        const pub = s.publication_name ?? s.source_publication;
        const title = s.source_title ?? s.title;
        return (
          <li key={i} className="flex gap-3">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-surface text-xs font-bold text-brand">{i + 1}</span>
            <span className="min-w-0">
              <span className="font-semibold">{pub}</span>{title ? <>, “{title}”</> : null}
              {s.published_date ? ` (${s.published_date})` : ""}
              {url && <> — <a href={url} rel="noopener nofollow" className="break-all text-brand underline-offset-2 hover:underline">{new URL(url).hostname}</a></>}
              {s.archive_url && <> · <a href={s.archive_url} rel="noopener nofollow" className="text-brand hover:underline">archive</a></>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Skeleton shown while a public page is loading. */
export function PageLoading() {
  return (
    <div role="status" aria-live="polite" className="animate-pulse space-y-6">
      <span className="sr-only">Loading…</span>
      <div className="h-1 w-14 bg-burgundy" />
      <div className="h-10 w-2/3 rounded bg-muted" />
      <div className="h-5 w-1/2 rounded bg-muted" />
      <div className="grid gap-6 pt-6 md:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="space-y-3"><div className="h-3 w-20 rounded bg-muted" /><div className="h-6 rounded bg-muted" /><div className="h-4 w-4/5 rounded bg-muted" /></div>)}
      </div>
    </div>
  );
}
