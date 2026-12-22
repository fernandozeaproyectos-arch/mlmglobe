import { ArticleCover } from "./ArticleCover";
import type { ReactNode } from "react";
import { fmtDate, path, t, type Lang } from "@/lib/public/i18n";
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

export function PageHeader({ title, intro, kicker, aside }: { title: string; intro?: string | null; kicker?: ReactNode; aside?: ReactNode; compact?: boolean }) {
  return <header className="portal-pagehead"><div>{kicker && <div className="portal-kicker">{kicker}</div>}<h1>{title}</h1>{intro && <p>{intro}</p>}</div>{aside}</header>;
}
export function SectionTitle({ children, href, more }: { children: ReactNode; href?: string; more?: string }) {
  return <div className="portal-section-heading"><h2>{children}</h2>{href && more && <a href={href}>{more}</a>}</div>;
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

/** Uploaded portal feed: a full-width photo lead followed by horizontal story cards. */
export function ArticleItem({ lang, a, size = "md", withImage = false, priority = false }: { lang: Lang; a: any; size?: "lg" | "md" | "sm"; withImage?: boolean; priority?: boolean }) {
  const href = path(lang, "news", a.slug);
  if (size === "lg") return <article className="portal-hero"><a href={href}>
    {withImage && <ArticleCover lang={lang} slug={a.slug} imagePath={a.image_path} alt={a.image_alt ?? ""} width={a.image_width ?? 1600} height={a.image_height ?? 900} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} />}
    <div className="portal-shade" /><div className="portal-hero-copy"><h2>{a.title}</h2><time dateTime={a.published_at}>{fmtDate(a.published_at, lang)}</time></div>
  </a></article>;
  return <article className="portal-news-card"><a href={href}>
    {withImage && <ArticleCover lang={lang} slug={a.slug} imagePath={a.image_path} alt={a.image_alt ?? ""} width={104} height={104} loading="lazy" />}
    <div className="portal-news-text"><h3>{a.title}</h3>{a.dek && <p>{a.dek.slice(0, 90)}{a.dek.length > 90 ? "…" : ""}</p>}<time dateTime={a.published_at}>{fmtDate(a.published_at, lang)}</time></div>
  </a></article>;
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

export function EmptyState({ title, text, actions, eyebrow }: { title: string; text?: string | null; actions?: ReactNode; eyebrow?: string }) {
  return <div className="portal-empty">{eyebrow && <p>{eyebrow}</p>}<p>{title}</p>{text && <p>{text}</p>}{actions && <div className="mt-4">{actions}</div>}</div>;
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
