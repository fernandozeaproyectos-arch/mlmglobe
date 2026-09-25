import { Link, useRouterState } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { PRIMARY_NAV, INSTITUTIONAL, PAGE_KEY, path, t, type Lang, type Section } from "@/lib/public/i18n";
import type { PublicSettings } from "@/lib/public/db.server";

export type ShellData = { settings: PublicSettings; origin: string; publishedPages: string[]; hasAuthors: boolean };

export function Wordmark({ lang, settings }: { lang: Lang; settings: PublicSettings }) {
  return (
    <Link to="/$lang" params={{ lang }} className="group inline-flex flex-col leading-none" aria-label={`${settings.wordmark_text} — ${t(lang).home}`}>
      {settings.logo_url ? (
        <img src={settings.logo_url} alt={settings.wordmark_text} className="h-7 w-auto" width={160} height={28} />
      ) : (
        <span className="wordmark text-xl text-ink sm:text-2xl">{settings.wordmark_text}</span>
      )}
      <span className="mt-1 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
        {lang === "en" ? settings.descriptor_en : settings.descriptor_es}
      </span>
    </Link>
  );
}

function navHref(lang: Lang, s: Section | "home") {
  return s === "home" ? path(lang) : path(lang, s);
}

/** Language switch targets the equivalent page only when it is known to exist; otherwise the other edition's home. */
export function LangSwitch({ lang, alternate }: { lang: Lang; alternate?: string | null | undefined }) {
  const other: Lang = lang === "en" ? "es" : "en";
  return (
    <a href={alternate ?? path(other)} hrefLang={other} lang={other} className="text-sm text-foreground underline-offset-4 hover:underline">
      <span className="sr-only">{t(lang).language}: </span>{t(lang).other_lang}
    </a>
  );
}

export function SiteShell({ lang, shell, alternate, children }: { lang: Lang; shell: ShellData; alternate?: string | null | undefined; children: ReactNode }) {
  const L = t(lang);
  const [open, setOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isActive = (href: string) => (href === `/${lang}/` ? pathname === href || pathname === `/${lang}` : pathname.startsWith(href));
  const s = shell.settings;
  const inst = INSTITUTIONAL.filter((x) => shell.publishedPages.includes(PAGE_KEY[x]!) || x === "about");
  const contacts = [s.contact_editorial, s.contact_corrections, s.contact_partnerships].filter(Boolean) as string[];
  return (
    <div className="site min-h-screen" lang={lang}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-ink focus:px-3 focus:py-2 focus:text-ink-foreground">
        {L.skip}
      </a>
      <header className="border-b border-divider bg-background">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Wordmark lang={lang} settings={s} />
          <div className="flex items-center gap-4">
            <form action={path(lang, "search")} method="get" role="search" className="hidden md:block">
              <label htmlFor="hdr-q" className="sr-only">{L.search_label}</label>
              <input id="hdr-q" name="q" type="search" placeholder={L.search} maxLength={80}
                className="w-44 border-b border-input bg-transparent px-1 py-1 text-sm placeholder:text-muted-foreground focus:border-accent focus:outline-none" />
            </form>
            <LangSwitch lang={lang} alternate={alternate} />
            <button type="button" className="text-sm md:hidden" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((v) => !v)}>
              {open ? L.close : L.menu}
            </button>
          </div>
        </div>
        <nav aria-label={lang === "en" ? "Primary" : "Principal"} className="border-t border-divider">
          <ul id="mobile-nav" className={`mx-auto max-w-6xl flex-col px-4 sm:px-6 md:flex md:flex-row md:gap-6 ${open ? "flex" : "hidden"}`}>
            {PRIMARY_NAV.map((k) => {
              const href = navHref(lang, k);
              return (
                <li key={k}>
                  <a href={href} aria-current={isActive(href) ? "page" : undefined}
                    className={`block py-3 text-sm tracking-wide ${isActive(href) ? "text-ink underline decoration-accent decoration-2 underline-offset-[14px]" : "text-foreground hover:text-accent"}`}>
                    {L[k]}
                  </a>
                </li>
              );
            })}
            <li className="md:hidden"><a href={path(lang, "search")} className="block py-3 text-sm">{L.search}</a></li>
          </ul>
        </nav>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
      <footer className="mt-16 border-t border-divider bg-ink text-ink-foreground">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-3">
          <div>
            <p className="wordmark text-lg">{s.wordmark_text}</p>
            <p className="mt-1 text-xs uppercase tracking-[0.14em] opacity-80">{lang === "en" ? s.descriptor_en : s.descriptor_es}</p>
            <p className="mt-4 max-w-xs text-sm opacity-90">{L.publication}</p>
          </div>
          <nav aria-label={lang === "en" ? "Publication" : "Publicación"}>
            <ul className="space-y-2 text-sm">
              {inst.map((k) => <li key={k}><a className="hover:underline" href={path(lang, k)}>{L[k]}</a></li>)}
              {shell.hasAuthors && <li><a className="hover:underline" href={path(lang, "authors")}>{L.authors}</a></li>}
              <li><a className="hover:underline" href={path(lang, "partner")}>{L.partner}</a></li>
              <li><a className="hover:underline" href={path(lang, "newsletter")}>{L.newsletter}</a></li>
              <li><a className="hover:underline" href={`/feeds/${lang}.xml`}>RSS</a></li>
            </ul>
          </nav>
          <div className="text-sm">
            {contacts.length > 0 && (
              <>
                <p className="font-semibold">{L.footer_contact}</p>
                <ul className="mt-2 space-y-1">{contacts.map((c) => <li key={c}><a className="hover:underline" href={`mailto:${c}`}>{c}</a></li>)}</ul>
              </>
            )}
            {s.social_links.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-3">
                {s.social_links.map((l) => <li key={l.url}><a className="hover:underline" href={l.url} rel="me noopener">{l.label}</a></li>)}
              </ul>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
