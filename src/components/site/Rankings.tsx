import { useState } from "react";
import { path, t, fmtDate, type Lang } from "@/lib/public/i18n";
import { rt, fmtMoney, fmtGrowth } from "@/lib/rankings/text";
import { submitCorrection } from "@/lib/rankings/rankings.functions";
import { SectionTitle, DefList } from "./Parts";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const rpath = (lang: Lang, page?: string) => `${path(lang, "rankings")}${page ? `/${page}` : ""}`;

function StatusBadge({ lang, s }: { lang: Lang; s: string }) {
  return <span className="rounded bg-surface px-2 py-0.5 text-xs font-semibold text-muted-foreground">{rt(lang).statuses[s] ?? s}</span>;
}
function RankChange({ lang, r }: { lang: Lang; r: any }) {
  if (r.is_new) return <span className="ml-1 text-xs font-bold text-burgundy">{rt(lang).new}</span>;
  if (r.rank_change == null) return null;
  return <span className="ml-1 text-xs text-muted-foreground" aria-label={`rank change ${r.rank_change}`}>{r.rank_change > 0 ? `↑${r.rank_change}` : r.rank_change < 0 ? `↓${-r.rank_change}` : "—"}</span>;
}

export function FinancialBlock({ lang, f }: { lang: Lang; f: any }) {
  const R = rt(lang); const d = f.details ?? {};
  return (
    <section className="mt-10"><SectionTitle href={rpath(lang, "global-revenue")} more={R.gr_title}>{R.fin_title}</SectionTitle>
      <DefList rows={[
        [R.latest_rev, `${fmtMoney(d.revenue_reported, d.currency_reported, lang)}${d.currency_reported !== "USD" ? ` (${fmtMoney(f.revenue_usd, "USD", lang)})` : ""}`],
        [R.fy, `FY${f.fiscal_year}`],
        ...(d.growth_pct != null ? [[R.growth, fmtGrowth(d.growth_pct)] as [string, any]] : []),
        [R.gr_rank, `#${f.rank}`],
        [R.status, <StatusBadge key="s" lang={lang} s={d.data_status} />],
        ...(d.source_url ? [[R.source, <a key="u" className="text-brand underline" rel="noopener nofollow" href={d.source_url}>{d.sec_filed ? `${R.sec_filed} · ${d.form_type}` : R.view_source}</a>] as [string, any]] : []),
      ]} />
    </section>
  );
}

export function RankingsHub({ lang, editions }: { lang: Lang; editions: any[] }) {
  const R = rt(lang); const L = t(lang);
  const card = "card-link block p-5";
  return (
    <>
      <div className="grid gap-4 md:grid-cols-3">
        <a className={card} href={rpath(lang, "global-revenue")}><h2 className="font-display text-2xl text-brand">{R.gr_title}</h2><p className="mt-2 text-sm text-muted-foreground">{R.gr_sub}</p></a>
        <a className={card} href={rpath(lang, "industry-moves")}><h2 className="font-display text-2xl text-brand">{R.im_title}</h2><p className="mt-2 text-sm text-muted-foreground">{R.im_sub}</p></a>
        <div className="border border-divider p-5"><h2 className="font-display text-2xl text-brand">{R.mo_title}</h2><p className="eyebrow mt-2">{R.mo_status}</p><p className="mt-2 text-sm text-muted-foreground">{R.mo_text}</p></div>
      </div>
      <p className="mt-6 text-sm"><a className="text-brand underline" href={rpath(lang, "methodology")}>{R.meth_title}</a></p>
      {editions.length > 0 && (
        <ul className="mt-8 divide-y divide-divider border-y border-divider">
          {editions.map((r) => <li key={r.slug} className="py-5"><a href={path(lang, "data", r.slug)} className="font-display text-2xl text-brand hover:text-burgundy">{lang !== "es" ? r.title_en : r.title_es}</a><p className="text-sm text-muted-foreground">{lang !== "es" ? r.methodology_name_en : r.methodology_name_es}{r.cutoff_date ? ` · ${L.cutoff}: ${r.cutoff_date}` : ""}</p></li>)}
        </ul>
      )}
    </>
  );
}

export function GlobalRevenueTable({ lang, d, sec }: { lang: Lang; d: any; sec: boolean }) {
  const R = rt(lang);
  const base = rpath(lang, "global-revenue");
  const q = (o: { year?: number; sec?: boolean }) => { const p = new URLSearchParams(); if (o.year) p.set("year", String(o.year)); if (o.sec) p.set("sec", "1"); const s = p.toString(); return s ? `${base}?${s}` : base; };
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <a className={!sec ? "btn-brand" : "btn-outline"} href={q({ year: d.year })}>{R.all}</a>
        <a className={sec ? "btn-brand" : "btn-outline"} href={q({ year: d.year, sec: true })}>{R.sec}</a>
        {d.years.length > 1 && d.years.map((y: number) => <a key={y} className={y === d.year ? "font-bold underline" : "underline"} href={q({ year: y, sec })}>FY{y}</a>)}
      </div>
      {!d.rows.length ? <p className="border-y border-divider py-6 text-muted-foreground">{R.gr_none}</p> : (
        <table className="w-full text-sm">
          <thead><tr className="border-b border-divider text-left">
            <th className="py-2">{R.rank}</th><th>{R.company}</th><th className="text-right">{R.rev_usd}</th>
            <th className="hidden text-right md:table-cell">{R.rev_rep}</th><th className="text-right">{R.growth}</th>
            <th className="hidden md:table-cell">{R.status}</th><th className="hidden md:table-cell">{R.source}</th>
          </tr></thead>
          <tbody>{d.rows.map((r: any) => (
            <tr key={r.rank + (r.company_slug ?? r.trade_name)} className="border-b border-divider">
              <td className="py-2 font-semibold">{r.rank}<RankChange lang={lang} r={r} /></td>
              <td>{r.company_slug ? <a className="hover:text-burgundy" href={path(lang, "companies", r.company_slug)}>{r.trade_name ?? r.legal_name}</a> : r.trade_name}</td>
              <td className="text-right">{fmtMoney(r.revenue_usd, "USD", lang)}</td>
              <td className="hidden text-right md:table-cell">{fmtMoney(r.details.revenue_reported, r.details.currency_reported, lang)}</td>
              <td className="text-right">{fmtGrowth(r.details.growth_pct)}</td>
              <td className="hidden md:table-cell"><StatusBadge lang={lang} s={r.details.data_status} /></td>
              <td className="hidden md:table-cell">{r.details.source_url ? <a className="text-brand underline" rel="noopener nofollow" href={r.details.source_url}>{r.details.sec_filed ? `${R.sec_filed} · ${r.details.form_type}` : R.view_source}</a> : "—"}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </>
  );
}

export function IndustryMovesList({ lang, items, category }: { lang: Lang; items: any[]; category?: string | undefined }) {
  const R = rt(lang); const base = rpath(lang, "industry-moves");
  return (
    <>
      <p className="mb-3 text-sm text-muted-foreground">{R.im_window}</p>
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <a className={!category ? "font-bold underline" : "underline"} href={base}>{R.all_cats}</a>
        {Object.entries(R.cats).map(([k, v]) => <a key={k} className={category === k ? "font-bold underline" : "underline"} href={`${base}?category=${k}`}>{v}</a>)}
      </div>
      {!items.length ? <p className="border-y border-divider py-6 text-muted-foreground">{R.im_none}</p> : (
        <ul className="divide-y divide-divider border-y border-divider">{items.map((i) => (
          <li key={i.key} className="py-4">
            <p className="eyebrow">{R.cats[i.category]} · <time dateTime={i.date}>{fmtDate(i.date, lang)}</time> · <a className="hover:text-burgundy" href={path(lang, "companies", i.company_slug)}>{i.company_name}</a></p>
            <a className="font-display text-xl text-brand hover:text-burgundy" href={path(lang, "news", i.slug)}>{i.title}</a>
            <p className="text-xs text-muted-foreground">{R.sources(i.sources)}</p>
          </li>
        ))}</ul>
      )}
    </>
  );
}

const METH = {
  en: [
    ["Global Revenue", "Companies are ordered by documented annual revenue for a single fiscal year, converted to US dollars. Fiscal years are never mixed to fill the ranking. The page states how many companies have documented data; we never call it a “Top 100” unless 100 companies qualify."],
    ["Fiscal years and reported currency", "Each fiscal year is stored separately with the revenue and currency exactly as the company reported them. The original figure is never overwritten."],
    ["USD conversion", "USD values are used only to compare companies internationally. We use the average exchange rate for the company’s fiscal period, never the rate on the day we collected the data, and we record the method, rate and source. Companies that report in USD are not converted."],
    ["Revenue growth", "Growth = (current fiscal-year revenue − previous fiscal-year revenue) ÷ previous fiscal-year revenue × 100, calculated in the reported currency. It is shown only for two consecutive, comparable fiscal years; if the currency, reporting basis or period changes, growth is not shown."],
    ["SEC EDGAR", "For companies that file with the U.S. Securities and Exchange Commission, revenue is read automatically from the SEC’s official XBRL data (data.sec.gov). Only annual reports (10-K, 20-F, 40-F and their amendments) are used; quarterly reports never count as annual revenue. When several revenue concepts could apply and disagree, the figure goes to editorial review instead of being published. Each figure links to its filing and accession number."],
    ["Source quality A–E", "A: audited statements, SEC or regulatory filings. B: official company disclosure or a recognized institution or association. C: reputable industry publication. D: other secondary source. E: weak or unverified source. Source quality is separate from review status, and D or E sources are never eligible."],
    ["Data status", "Verified: a validated A source. Officially Reported: a B source directly attributable to the company or institution. Industry Reported: a reputable C source without primary documentation."],
    ["Missing data", "Missing data is shown as missing, never as zero. Absence from a ranking does not imply poor company performance; sufficient comparable data may simply be unavailable."],
    ["Publication", "New data first updates an internal preview. An editor reviews it and publishes; each publication is saved permanently with its positions, previous positions and methodology version. Positions are calculated from the data and are never edited by hand."],
    ["Corrections", "Anyone can request a correction with evidence. Requests are reviewed by editors and never change published data automatically."],
    ["Industry Moves", "A dated list of verified corporate developments from published MLM Globe articles with sources: expansion, leadership, M&A, partnerships, products, operations and regulatory milestones. It is not a ranking and assigns no scores."],
    ["Momentum baseline", "We are building longitudinal datasets across financial, digital, search, social and corporate activity signals before publishing the MLMGlobe Momentum ranking. History starts on the day each metric is first collected; nothing is backfilled or estimated."],
    ["Methodology version", "Global Revenue methodology v1.0, effective 28 September 2026. Every published snapshot records the version used."],
    ["Independence", "Advertising, sponsorships, paid content, partnerships, or commercial relationships do not influence MLMGlobe Rankings."],
  ],
  es: [
    ["Ingresos Globales", "Las compañías se ordenan por ingresos anuales documentados de un solo ejercicio fiscal, convertidos a dólares. Nunca se mezclan ejercicios para completar el ranking. La página indica cuántas compañías tienen datos documentados; no lo llamamos “Top 100” salvo que califiquen 100 compañías."],
    ["Ejercicios fiscales y moneda reportada", "Cada ejercicio se guarda por separado con los ingresos y la moneda tal como los reportó la compañía. La cifra original nunca se sobrescribe."],
    ["Conversión a USD", "Los valores en USD se usan solo para comparar internacionalmente. Usamos el tipo de cambio promedio del periodo fiscal de la compañía, nunca el del día de captura, y registramos el método, la tasa y la fuente. Las compañías que reportan en USD no se convierten."],
    ["Crecimiento de ingresos", "Crecimiento = (ingresos del ejercicio actual − ingresos del ejercicio anterior) ÷ ingresos del ejercicio anterior × 100, calculado en la moneda reportada. Solo se muestra para dos ejercicios consecutivos y comparables; si cambian la moneda, la base de reporte o el periodo, no se muestra."],
    ["SEC EDGAR", "Para las compañías que reportan ante la Comisión de Bolsa y Valores de EE. UU. (SEC), los ingresos se leen automáticamente de los datos XBRL oficiales (data.sec.gov). Solo se usan informes anuales (10-K, 20-F, 40-F y sus enmiendas); los trimestrales nunca cuentan como ingresos anuales. Si varios conceptos de ingresos podrían aplicar y no coinciden, la cifra pasa a revisión editorial en lugar de publicarse. Cada cifra enlaza a su documento y número de acceso."],
    ["Calidad de fuente A–E", "A: estados auditados, documentos ante la SEC o reguladores. B: divulgación oficial de la compañía o de una institución o asociación reconocida. C: publicación reputada de la industria. D: otra fuente secundaria. E: fuente débil o no verificada. La calidad es distinta del estado de revisión, y las fuentes D o E nunca son elegibles."],
    ["Estado del dato", "Verificado: fuente A validada. Reportado oficialmente: fuente B atribuible directamente a la compañía o institución. Reportado por la industria: fuente C reputada sin documentación primaria."],
    ["Datos faltantes", "Los datos faltantes se muestran como faltantes, nunca como cero. La ausencia en un ranking no implica un mal desempeño de la compañía; puede que simplemente no haya datos comparables suficientes."],
    ["Publicación", "Los datos nuevos primero actualizan una vista previa interna. Un editor la revisa y la publica; cada publicación se guarda de forma permanente con puestos, puestos anteriores y versión de la metodología. Los puestos se calculan a partir de los datos y nunca se editan a mano."],
    ["Correcciones", "Cualquiera puede solicitar una corrección con evidencia. Los editores revisan las solicitudes, que nunca modifican automáticamente los datos publicados."],
    ["Movimientos de la Industria", "Lista fechada de novedades corporativas verificadas, tomada de artículos publicados de MLM Globe con fuentes: expansión, liderazgo, fusiones y adquisiciones, alianzas, productos, operaciones y hitos regulatorios. No es un ranking y no asigna puntuaciones."],
    ["Base de Momentum", "Estamos construyendo series históricas de señales financieras, digitales, de búsqueda, sociales y de actividad corporativa antes de publicar el ranking MLMGlobe Momentum. El historial empieza el día en que se recoge cada métrica por primera vez; nada se rellena ni se estima."],
    ["Versión de la metodología", "Metodología de Ingresos Globales v1.0, vigente desde el 28 de septiembre de 2026. Cada publicación registra la versión utilizada."],
    ["Independencia", "La publicidad, los patrocinios, el contenido pagado, las alianzas o las relaciones comerciales no influyen en los MLMGlobe Rankings. (Advertising, sponsorships, paid content, partnerships, or commercial relationships do not influence MLMGlobe Rankings.)"],
  ],
};

export function Methodology({ lang }: { lang: Lang }) {
  return <div className="max-w-3xl space-y-6">{METH[lang === "es" ? "es" : "en"].map(([h, p]) => <section key={h}><h2 className="font-display text-2xl text-brand">{h}</h2><p className="mt-2 leading-relaxed">{p}</p></section>)}<CorrectionForm lang={lang} /></div>;
}

export function CorrectionForm({ lang }: { lang: Lang }) {
  const R = rt(lang);
  const [started] = useState(() => Date.now());
  const [state, setState] = useState<"idle" | "sending" | "ok" | "off" | "err">("idle");
  const inp = "mt-1 w-full rounded border border-divider bg-background px-2 py-1";
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setState("sending");
    const f = new FormData(e.currentTarget);
    const g = (k: string) => String(f.get(k) ?? "");
    const r = await submitCorrection({ data: { field: g("field"), oldValue: g("old"), proposedValue: g("new"), evidenceUrl: g("url"), name: g("name"), email: g("email"), hp: g("hp"), startedAt: started, consent: f.get("consent") === "on" } as never });
    setState(r.ok ? "ok" : "disabled" in r && r.disabled ? "off" : "err");
  }
  return (
    <section className="border-t border-divider pt-6"><h2 className="font-display text-2xl text-brand">{R.corr_title}</h2>
      {state === "ok" ? <p className="mt-2">{R.corr_ok}</p> : state === "off" ? <p className="mt-2 text-muted-foreground">{R.corr_off}</p> : (
        <form onSubmit={onSubmit} className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">{R.corr_field}<input name="field" required maxLength={200} className={inp} /></label>
          <label className="text-sm">{R.corr_old}<input name="old" maxLength={2000} className={inp} /></label>
          <label className="text-sm">{R.corr_new}<input name="new" required maxLength={2000} className={inp} /></label>
          <label className="text-sm">{R.corr_evidence}<input name="url" type="url" maxLength={2000} className={inp} /></label>
          <label className="text-sm">{R.corr_name}<input name="name" required maxLength={200} className={inp} /></label>
          <label className="text-sm">{R.corr_email}<input name="email" type="email" required maxLength={254} className={inp} /></label>
          <input name="hp" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
          <label className="text-sm sm:col-span-2"><input name="consent" type="checkbox" required className="mr-2" />{R.consent}</label>
          <div className="sm:col-span-2"><button className="btn-brand" disabled={state === "sending"}>{R.corr_send}</button>{state === "err" && <span className="ml-3 text-sm text-destructive">{t(lang).error_title}</span>}</div>
        </form>
      )}
    </section>
  );
}
