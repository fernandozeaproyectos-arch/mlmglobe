import { useParams, useRouter } from "@tanstack/react-router";
import { isLang, path, t, type Lang } from "@/lib/public/i18n";
import isotype from "@/assets/mlm-isotype.png.asset.json";

function useLang(): Lang {
  const p = useParams({ strict: false }) as { lang?: string };
  return p.lang && isLang(p.lang) ? p.lang : "en";
}

function Frame({ code, title, text, children }: { code: string; title: string; text: string; children: React.ReactNode }) {
  return (
    <section className="grid items-center gap-10 py-10 md:grid-cols-[minmax(0,1fr)_auto] md:py-16">
      <div className="max-w-xl">
        <p className="eyebrow">{code}</p>
        <h1 className="font-display mt-3 text-4xl leading-tight text-brand sm:text-5xl">{title}</h1>
        <p className="mt-4 text-lg text-muted-foreground">{text}</p>
        <div className="mt-8 flex flex-wrap gap-3">{children}</div>
      </div>
      <img src={isotype.url} alt="" aria-hidden="true" className="hidden h-56 w-56 opacity-90 md:block" width={224} height={224} />
    </section>
  );
}

/** 404 body rendered inside the public shell (the HTTP status is 404). */
export function NotFoundBody() {
  const lang = useLang();
  const L = t(lang);
  return (
    <Frame code="404" title={L.not_found} text={L.not_found_text}>
      <a href={path(lang)} className="btn-brand">{L.go_home}</a>
      <a href={path(lang, "news")} className="btn-outline">{L.news}</a>
      <a href={path(lang, "search")} className="btn-outline">{L.search}</a>
    </Frame>
  );
}

export function ErrorBody() {
  const lang = useLang();
  const L = t(lang);
  const router = useRouter();
  return (
    <Frame code="Error" title={L.error_title} text={L.error_text}>
      <button type="button" className="btn-brand" onClick={() => router.invalidate()}>{L.retry}</button>
      <a href={path(lang)} className="btn-outline">{L.go_home}</a>
    </Frame>
  );
}
