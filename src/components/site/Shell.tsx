import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { Search, Moon, Sun, Settings, Menu, X, ArrowRight, Home, Building2, Users, ChartNoAxesColumn, Globe, Handshake, Instagram, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LANGS, path, t, type Lang, type Section } from "@/lib/public/i18n";
import type { PublicSettings } from "@/lib/public/db.server";
import logoColor from "@/assets/imported/logo-color.png.asset.json";
import logoWhite from "@/assets/imported/logo-white.png.asset.json";

export type ShellData = { settings: PublicSettings; origin: string; publishedPages: string[]; hasAuthors: boolean };
export type AltMap = Partial<Record<Lang, string>>;
export function Wordmark({ lang, settings }: { lang: Lang; settings: PublicSettings }) {
  return <Link to="/$lang" params={{ lang }} aria-label="MLM Globe"><img src={logoColor.url} alt={settings.wordmark_text} className="portal-logo" width={130} height={34} /></Link>;
}
export function LangSwitch({ lang, alternate }: { lang: Lang; alternate?: AltMap | null | undefined }) {
  return <div className="portal-languages" aria-label={t(lang).language}>{LANGS.map(l => <a key={l} aria-current={l === lang ? "page" : undefined} href={alternate?.[l] ?? path(l)} hrefLang={l}>{l.toUpperCase()}</a>)}</div>;
}
const NAV = [
  { section: undefined, key: "news", icon: Home },
  { section: "companies", key: "companies", icon: Building2 },
  { section: "people", key: "people", icon: Users },
  { section: "rankings", key: "rankings", icon: ChartNoAxesColumn },
  { section: "markets", key: "markets", icon: Globe },
  { section: "partner", key: "partner", icon: Handshake },
] as const;
export function SiteShell({ lang, shell, alternate, children }: { lang: Lang; shell: ShellData; alternate?: AltMap | null | undefined; children: ReactNode }) {
  const L = t(lang);
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [dark, setDark] = useState(false);
  const pathname = useRouterState({ select: s => s.location.pathname });
  useEffect(() => { setDark(localStorage.getItem("portal-theme") === "dark"); }, []);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setMenu(false); setSearch(false); } }; window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key); }, []);
  const theme = (value: boolean) => { setDark(value); localStorage.setItem("portal-theme", value ? "dark" : "light"); };
  const active = (section?: Section) => section ? pathname.startsWith(path(lang, section)) : pathname === path(lang) || pathname === path(lang) + "/" || pathname === path(lang, "news");
  const links = (side = false) => NAV.map(n => <a key={n.key} href={path(lang, n.section)} aria-current={active(n.section) ? "page" : undefined}>{side && <n.icon size={19} />}{L[n.key]}</a>);
  return <div className="site portal" data-theme={dark ? "dark" : "light"} lang={lang}>
    <a href="#main" className="sr-only focus:not-sr-only">{L.skip}</a>
    <header className="portal-appbar"><div className="portal-bar-inner">
      <Wordmark lang={lang} settings={shell.settings} />
      <nav className="portal-desktop" aria-label="Primary">{links()}</nav>
      <div className="portal-actions">
        <Button variant="outline" size="icon" className="portal-icon" title={L.search} aria-label={L.search} aria-expanded={search} onClick={() => setSearch(!search)}><Search /></Button>
        <Button variant="outline" size="icon" className="portal-icon" title={dark ? "Light" : "Dark"} aria-label="Theme" onClick={() => theme(!dark)}>{dark ? <Sun /> : <Moon />}</Button>
        <Button asChild variant="outline" size="icon" className="portal-icon" title="Admin"><Link to="/admin"><Settings /><span className="sr-only">Admin</span></Link></Button>
        <Button variant="outline" size="icon" className="portal-icon portal-menu-button" title={L.menu} aria-label={L.menu} aria-expanded={menu} onClick={() => setMenu(true)}><Menu /></Button>
      </div>
    </div>{search && <form className="portal-search" action={path(lang, "search")} role="search"><Search size={19} /><input autoFocus name="q" type="search" aria-label={L.search_label} placeholder={L.search_hint} maxLength={200} /><Button size="icon" type="submit" aria-label={L.search_btn}><ArrowRight /></Button></form>}</header>
    {menu && <div className="portal-overlay" onClick={() => setMenu(false)} />}
    <aside className={`portal-sidenav ${menu ? "is-open" : ""}`} inert={!menu} aria-label={L.menu}>
      <div className="portal-side-head"><img src={logoColor.url} alt="MLM Globe" width={120} height={30} /><Button className="portal-icon" variant="outline" size="icon" aria-label={L.close} onClick={() => setMenu(false)}><X /></Button></div>
      <nav>{links(true)}</nav><p className="portal-side-label">{L.language}</p><LangSwitch lang={lang} alternate={alternate} />
      <p className="portal-side-label">Theme</p><div className="portal-theme-buttons"><Button variant="outline" onClick={() => theme(false)}><Sun />Light</Button><Button variant="outline" onClick={() => theme(true)}><Moon />Dark</Button></div>
    </aside>
    <main id="main" className="portal-page" tabIndex={-1}>{children}</main>
    <nav className="portal-dock" aria-label="Mobile navigation">
      <a href={path(lang)} aria-current={active() ? "page" : undefined}><Home size={19} />{L.home}</a>
      <a href={path(lang, "search")}><Search size={19} />{L.search}</a>
      <Button variant="ghost" onClick={() => setMenu(true)} aria-label={L.menu}><Menu size={19} />{L.menu}</Button>
      <Link to="/admin"><Settings size={19} />Admin</Link>
    </nav>
    <footer className="portal-footer"><div className="portal-footer-inner"><div><img src={logoWhite.url} alt="MLM Globe" width={130} height={34} /><p>{L.publication}</p></div><nav>{links()}</nav><div className="portal-footer-contact"><a href="https://www.instagram.com/mlmglobe/" rel="me noopener noreferrer" target="_blank"><Instagram size={16} />@mlmglobe</a><a href="mailto:hello@mlmglobe.com"><Mail size={16} />hello@mlmglobe.com</a><LangSwitch lang={lang} alternate={alternate} /></div></div></footer>
  </div>;
}
