import type { ReactNode } from "react";
import { fmtDate, path, t, type Lang } from "@/lib/public/i18n";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function PageHeader({ title, intro, kicker }: { title: string; intro?: string | null; kicker?: ReactNode }) {
  return (
    <header className="mb-8 border-b border-divider pb-6">
      {kicker && <div className="mb-2 text-xs uppercase tracking-[0.14em] text-muted-foreground">{kicker}</div>}
      <h1 className="font-display text-3xl text-ink sm:text-4xl">{title}</h1>
      {intro && <p className="mt-3 max-w-2xl text-base text-muted-foreground">{intro}</p>}
    </header>
  );
}

export function SectionTitle({ children, href, more }: { children: ReactNode; href?: string; more?: string }) {
  return (
    <div className="mb-4 flex items-baseline justify-between border-b border-ink pb-2">
      <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-ink">{children}</h2>
      {href && more && <a href={href} className="text-sm text-accent hover:underline">{more}</a>}
    </div>
  );
}

export function PartnerLabel({ lang, sponsor }: { lang: Lang; sponsor?: string | null }) {
  return (
    <p className="inline-flex items-center gap-2 bg-partner px-2 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-partner-foreground">
      {t(lang).partner_content}{sponsor ? <span className="font-normal normal-case tracking-normal">· {sponsor}</span> : null}
    </p>
  );
}

export function ArticleItem({ lang, a, size = "md" }: { lang: Lang; a: any; size?: "lg" | "md" | "sm" }) {
  const L = t(lang);
  const cls = size === "lg" ? "text-3xl sm:text-4xl" : size === "md" ? "text-xl" : "text-base";
  return (
    <article className="group">
      <p className="text-xs uppercase tracking-[0.12em] text-muted-foreground">{L.formats_map[a.format as keyof typeof L.formats_map] ?? ""}</p>
      <h3 className={`font-display mt-1 text-ink ${cls}`}>
        <a href={path(lang, "news", a.slug)} className="hover:text-accent">{a.title}</a>
      </h3>
      {size !== "sm" && a.dek && <p className="mt-2 text-sm text-muted-foreground">{a.dek}</p>}
      <p className="mt-2 text-xs text-muted-foreground">
        {a.author_name ? `${L.by} ${a.author_name} · ` : ""}<time dateTime={a.published_at}>{fmtDate(a.published_at, lang)}</time>
      </p>
    </article>
  );
}

export function Pager({ lang, page, total, pageSize, hrefFor }: { lang: Lang; page: number; total: number; pageSize: number; hrefFor: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const L = t(lang);
  return (
    <nav aria-label={L.page} className="mt-10 flex items-center justify-between border-t border-divider pt-4 text-sm">
      {page > 1 ? <a rel="prev" href={hrefFor(page - 1)} className="text-accent hover:underline">← {L.prev}</a> : <span />}
      <span className="text-muted-foreground">{L.page} {page} / {pages}</span>
      {page < pages ? <a rel="next" href={hrefFor(page + 1)} className="text-accent hover:underline">{L.next} →</a> : <span />}
    </nav>
  );
}

export function Empty({ lang }: { lang: Lang }) {
  return <p className="py-10 text-muted-foreground">{t(lang).nothing_yet}</p>;
}

export function DefList({ rows }: { rows: [string, ReactNode][] }) {
  const r = rows.filter(([, v]) => v !== null && v !== undefined && v !== "");
  if (!r.length) return null;
  return (
    <dl className="divide-y divide-divider border-y border-divider text-sm">
      {r.map(([k, v]) => (
        <div key={k} className="grid grid-cols-3 gap-4 py-2">
          <dt className="text-muted-foreground">{k}</dt><dd className="col-span-2 text-foreground">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SourceList({ items }: { items: { publication_name?: string; source_publication?: string; source_title?: string | null; title?: string | null; url?: string; source_url?: string; published_date?: string | null; archive_url?: string | null }[] }) {
  if (!items.length) return null;
  return (
    <ol className="list-decimal space-y-2 pl-5 text-sm">
      {items.map((s, i) => {
        const url = s.url ?? s.source_url;
        const pub = s.publication_name ?? s.source_publication;
        const title = s.source_title ?? s.title;
        return (
          <li key={i}>
            <span className="font-medium">{pub}</span>{title ? <>, “{title}”</> : null}
            {s.published_date ? ` (${s.published_date})` : ""}
            {url && <> — <a href={url} rel="noopener nofollow" className="break-all text-accent hover:underline">{new URL(url).hostname}</a></>}
            {s.archive_url && <> · <a href={s.archive_url} rel="noopener nofollow" className="text-accent hover:underline">archive</a></>}
          </li>
        );
      })}
    </ol>
  );
}
