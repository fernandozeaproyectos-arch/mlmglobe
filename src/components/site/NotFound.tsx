import { useParams } from "@tanstack/react-router";
import { isLang, t, type Lang } from "@/lib/public/i18n";

/** 404 body rendered inside the public shell (the HTTP status is 404). */
export function NotFoundBody() {
  const p = useParams({ strict: false }) as { lang?: string };
  const lang: Lang = p.lang && isLang(p.lang) ? p.lang : "en";
  const L = t(lang);
  return (
    <div className="py-16 text-center">
      <h1 className="font-display text-3xl text-ink">{L.not_found}</h1>
      <p className="mt-3 text-muted-foreground">{L.not_found_text}</p>
      <a href={`/${lang}/`} className="mt-6 inline-block bg-ink px-4 py-2 text-sm text-ink-foreground hover:bg-accent">{L.go_home}</a>
    </div>
  );
}

export function ErrorBody() {
  return (
    <div className="py-16 text-center">
      <h1 className="font-display text-2xl text-ink">This page didn't load</h1>
      <p className="mt-3 text-muted-foreground">Please try again in a moment.</p>
    </div>
  );
}
