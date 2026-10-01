import { Link, useRouterState } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { Instagram, Mail } from "lucide-react";
import { LANGS, PRIMARY_NAV, INSTITUTIONAL, PAGE_KEY, path, t, type Lang, type Section } from "@/lib/public/i18n";
import type { PublicSettings } from "@/lib/public/db.server";
import logoColor from "@/assets/mlm-logo-color.png.asset.json";
import logoWhite from "@/assets/mlm-logo-white.png.asset.json";

export type ShellData = { settings: PublicSettings; origin: string; publishedPages: string[]; hasAuthors: boolean };

export function Wordmark({ lang, settings }: { lang: Lang; settings: PublicSettings }) {
  return (
    <Link to="/$lang" params={{ lang }} className="inline-flex shrink-0 items-center" aria-label={`${settings.wordmark_text} — ${t(lang).home}`}>
      <img src={logoColor.url} alt={settings.wordmark_text} className="h-8 w-auto object-contain sm:h-10" width={130} height={43} />
    </Link>
  );
}

function navHref(lang: Lang, s: Section | "home") {
  return s === "home" ? path(lang) : path(lang, s);
}

export type AltMap = Partial<Record<Lang, string>>;

/** Language switch: each edition links to the equivalent page only when it is known to exist; otherwise that edition's home. */
export function LangSwitch({ lang, alternate }: { lang: Lang; alternate?: AltMap | null | undefined }) {
  return (
    <span className="inline-flex items-center gap-1" role="group" aria-label={t(lang).language}>
      {LANGS.map((l) => l === lang
        ? <span key={l} aria-current="true" className="rounded bg-brand px-1.5 py-0.5 text-brand-foreground">{l.toUpperCase()}</span>
        : <a key={l} href={alternate?.[l] ?? path(l)} hrefLang={l} lang={l} title={t(l).other_lang} className="rounded px-1.5 py-0.5 text-foreground underline-offset-4 hover:underline">{l.toUpperCase()}</a>)}
    </span>
  );
}

export function SiteShell({ lang, shell, alternate, children }: { lang: Lang; shell: ShellData; alternate?: AltMap | null | undefined; children: ReactNode }) {
  const L = t(lang);
  const [open, setOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isActive = (href: string) => (href === `/${lang}/` ? pathname === href || pathname === `/${lang}` : pathname.startsWith(href));
  const s = shell.settings;
  const inst = INSTITUTIONAL.filter((x) => shell.publishedPages.includes(PAGE_KEY[x]!) || x === "about");
  const contacts = [s.contact_editorial, s.contact_corrections, s.contact_partnerships].filter(Boolean) as string[];
  return (
    <div className="site min-h-screen" lang={lang}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-brand focus:px-3 focus:py-2 focus:text-brand-foreground">
        {L.skip}
      </a>
      <header className="sticky top-0 z-40 border-b border-divider bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Wordmark lang={lang} settings={s} />
          <nav aria-label={lang !== "es" ? "Primary" : "Principal"} className="hidden lg:block">
            <ul className="flex items-center gap-7">
              {PRIMARY_NAV.filter((k) => k !== "home").map((k) => {
                const href = navHref(lang, k);
                const on = isActive(href);
                return (
                  <li key={k}>
                    <a href={href} aria-current={on ? "page" : undefined}
                      className={`relative block py-5 text-[15px] font-semibold ${on ? "text-brand after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-burgundy" : "text-foreground hover:text-brand"}`}>
                      {L[k]}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="flex items-center gap-3 sm:gap-4">
            <form action={path(lang, "search")} method="get" role="search" className="hidden md:block">
              <label htmlFor="hdr-q" className="sr-only">{L.search_label}</label>
              <input id="hdr-q" name="q" type="search" placeholder={L.search} maxLength={80}
                className="w-36 rounded-md border border-input bg-surface px-3 py-1.5 text-sm placeholder:text-muted-foreground focus:border-brand focus:outline-none xl:w-48" />
            </form>
            <a href={path(lang, "search")} className="text-sm font-semibold text-brand md:hidden">{L.search}</a>
            <span className="text-sm font-semibold uppercase"><LangSwitch lang={lang} alternate={alternate} /></span>
            <a href={path(lang, "partner")} className="hidden rounded-md bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground hover:bg-burgundy sm:inline-block">{L.partner}</a>
            <button type="button" className="rounded-md border border-input px-3 py-1.5 text-sm font-semibold lg:hidden" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((v) => !v)}>
              {open ? L.close : L.menu}
            </button>
          </div>
        </div>
        <nav id="mobile-nav" aria-label={lang !== "es" ? "Mobile" : "Móvil"} className={`border-t border-divider bg-background lg:hidden ${open ? "block" : "hidden"}`}
          onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
          <ul className="mx-auto max-w-7xl divide-y divide-divider px-4 sm:px-6">
            {[...PRIMARY_NAV.filter((k) => k !== "home"), "partner", "about", "contact", "search"].map((k) => {
              const href = navHref(lang, k as Section);
              return <li key={k}><a href={href} aria-current={isActive(href) ? "page" : undefined} className="block py-3 text-base font-semibold text-foreground aria-[current=page]:text-brand">{L[k as Section]}</a></li>;
            })}
            <li className="py-3 text-base font-semibold"><LangSwitch lang={lang} alternate={alternate} /></li>
          </ul>
        </nav>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
      <footer className="mt-20 border-t-4 border-burgundy bg-brand text-brand-foreground">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-4">
          <div>
            <img src={logoWhite.url} alt={s.wordmark_text} className="h-12 w-auto" width={144} height={48} loading="lazy" />
            <p className="mt-1 text-xs uppercase tracking-[0.14em] opacity-80">{lang === "en" ? s.descriptor_en : lang === "es" ? s.descriptor_es : L.descriptor}</p>
            <p className="mt-4 max-w-xs text-sm opacity-90">{L.publication}</p>
          </div>
          <nav aria-label={lang !== "es" ? "Sections" : "Secciones"}>
            <ul className="space-y-2 text-sm">
              {PRIMARY_NAV.filter((k) => k !== "home").map((k) => <li key={k}><a className="hover:underline" href={navHref(lang, k)}>{L[k]}</a></li>)}
            </ul>
          </nav>
          <nav aria-label={lang !== "es" ? "Publication" : "Publicación"}>
            <ul className="space-y-2 text-sm">
              {inst.map((k) => <li key={k}><a className="hover:underline" href={path(lang, k)}>{L[k]}</a></li>)}
              {shell.hasAuthors && <li><a className="hover:underline" href={path(lang, "authors")}>{L.authors}</a></li>}
              <li><a className="hover:underline" href={path(lang, "partner")}>{L.partner}</a></li>
              <li><a className="hover:underline" href={path(lang, "newsletter")}>{L.newsletter}</a></li>
              <li><a className="hover:underline" href={`/feeds/${lang}.xml`}>RSS</a></li>
            </ul>
          </nav>
          <div className="text-sm">
            <p className="font-semibold">{L.footer_contact}</p>
            <ul className="mt-2 space-y-2">
              <li>
                <a className="inline-flex items-center gap-2 hover:underline" href="https://www.instagram.com/mlmglobe/" target="_blank" rel="me noopener noreferrer" aria-label="Instagram @mlmglobe">
                  <Instagram className="h-4 w-4" aria-hidden="true" />@mlmglobe
                </a>
              </li>
              <li>
                <a className="inline-flex items-center gap-2 hover:underline" href="mailto:hello@mlmglobe.com">
                  <Mail className="h-4 w-4" aria-hidden="true" />hello@mlmglobe.com
                </a>
              </li>
              {contacts.filter((c) => c.toLowerCase() !== "hello@mlmglobe.com").map((c) => <li key={c}><a className="hover:underline" href={`mailto:${c}`}>{c}</a></li>)}
            </ul>
            {s.social_links.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-3">
                {s.social_links.map((l) => <li key={l.url}><a className="hover:underline" href={l.url} rel="me noopener">{l.label}</a></li>)}
              </ul>
            )}
          </div>
        </div>
        <div className="border-t border-brand-foreground/20">
          <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-2 px-4 py-4 text-xs opacity-80 sm:px-6">
            <span>© {new Date().getFullYear()} {s.wordmark_text}</span>
            <span className="flex gap-4">
              {inst.filter((k) => k === "privacy" || k === "terms").map((k) => <a key={k} className="hover:underline" href={path(lang, k)}>{L[k]}</a>)}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
