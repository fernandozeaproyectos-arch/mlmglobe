import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { submitInquiry, submitNewsletter } from "@/lib/public/forms.functions";
import { path, t, type Lang } from "@/lib/public/i18n";

type State = "idle" | "sending" | "done" | "error";
const input = "mt-1 w-full border border-input bg-card px-3 py-2 text-sm focus:border-accent focus:outline-none";

function useStarted() {
  const [startedAt, set] = useState(0);
  useEffect(() => set(Date.now()), []);
  return startedAt;
}

function Honeypot() {
  return (
    <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
      <label>Website<input name="company_website" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
    </div>
  );
}

function Status({ lang, state }: { lang: Lang; state: State }) {
  const L = t(lang);
  return (
    <p role="status" aria-live="polite" className="mt-3 text-sm">
      {state === "done" ? L.thanks : state === "error" ? <span className="text-destructive">{L.form_error}</span> : null}
    </p>
  );
}

export function NewsletterForm({ lang, enabled, compact }: { lang: Lang; enabled: boolean; compact?: boolean }) {
  const L = t(lang);
  const send = useServerFn(submitNewsletter);
  const startedAt = useStarted();
  const [state, setState] = useState<State>("idle");
  if (!enabled) return <p className="text-sm text-muted-foreground">{L.forms_disabled}</p>;
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState("sending");
    try {
      const r = await send({ data: { lang, email: String(f.get("email") ?? ""), consent: f.get("consent") === "on", hp: String(f.get("company_website") ?? ""), startedAt, sourcePath: window.location.pathname } as never });
      setState(r.ok ? "done" : "error");
    } catch { setState("error"); }
  }
  return (
    <form onSubmit={onSubmit} className="relative max-w-md" noValidate={false}>
      <Honeypot />
      <label htmlFor={`nl-email-${compact ? "c" : "f"}`} className="text-sm font-medium">{L.email}</label>
      <input id={`nl-email-${compact ? "c" : "f"}`} name="email" type="email" required maxLength={254} autoComplete="email" className={input} />
      <label className="mt-3 flex items-start gap-2 text-sm">
        <input type="checkbox" name="consent" required className="mt-1" />
        <span>{L.consent} <a className="text-accent underline" href={path(lang, "privacy")}>{L.privacy}</a></span>
      </label>
      <button type="submit" disabled={state === "sending"} className="mt-4 bg-ink px-4 py-2 text-sm text-ink-foreground hover:bg-accent disabled:opacity-60">{L.subscribe}</button>
      <Status lang={lang} state={state} />
    </form>
  );
}

export function InquiryForm({ lang, enabled, countries }: { lang: Lang; enabled: boolean; countries: { iso_code: string; name_en: string; name_es: string }[] }) {
  const L = t(lang);
  const send = useServerFn(submitInquiry);
  const startedAt = useStarted();
  const [state, setState] = useState<State>("idle");
  if (!enabled) return <p className="text-sm text-muted-foreground">{L.forms_disabled}</p>;
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const g = (k: string) => String(f.get(k) ?? "");
    setState("sending");
    try {
      const r = await send({ data: {
        lang, name: g("name"), email: g("email"), organization: g("organization"), website: g("website"), countryIso: g("country"),
        interest: g("interest"), message: g("message"), consent: f.get("consent") === "on", hp: g("company_website"), startedAt,
        sourcePath: window.location.pathname,
      } as never });
      setState(r.ok ? "done" : "error");
    } catch { setState("error"); }
  }
  const f = (id: string, label: string, el: React.ReactNode) => (<div><label htmlFor={id} className="text-sm font-medium">{label}</label>{el}</div>);
  return (
    <form onSubmit={onSubmit} className="relative grid max-w-2xl gap-4 sm:grid-cols-2">
      <Honeypot />
      {f("pi-name", L.name, <input id="pi-name" name="name" required minLength={2} maxLength={120} autoComplete="name" className={input} />)}
      {f("pi-email", L.work_email, <input id="pi-email" name="email" type="email" required maxLength={254} autoComplete="email" className={input} />)}
      {f("pi-org", L.organization, <input id="pi-org" name="organization" required minLength={2} maxLength={160} autoComplete="organization" className={input} />)}
      {f("pi-web", L.website, <input id="pi-web" name="website" type="url" maxLength={300} placeholder="https://" className={input} />)}
      {f("pi-country", L.country, (
        <select id="pi-country" name="country" className={input} defaultValue="">
          <option value="">—</option>
          {countries.map((c) => <option key={c.iso_code} value={c.iso_code}>{lang === "en" ? c.name_en : c.name_es}</option>)}
        </select>
      ))}
      {f("pi-interest", L.interest, (
        <select id="pi-interest" name="interest" required className={input}>
          {Object.entries(L.partner_types).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      ))}
      <div className="sm:col-span-2">{f("pi-msg", L.message, <textarea id="pi-msg" name="message" required minLength={10} maxLength={4000} rows={5} className={input} />)}</div>
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="consent" required className="mt-1" />
        <span>{lang === "en" ? "I agree that MLM Globe may use these details to answer my inquiry, as described in the" : "Acepto que MLM Globe use estos datos para responder a mi consulta, según el aviso de"} <a className="text-accent underline" href={path(lang, "privacy")}>{L.privacy}</a>.</span>
      </label>
      <div className="sm:col-span-2">
        <button type="submit" disabled={state === "sending"} className="bg-ink px-4 py-2 text-sm text-ink-foreground hover:bg-accent disabled:opacity-60">{L.send}</button>
        <Status lang={lang} state={state} />
      </div>
    </form>
  );
}
