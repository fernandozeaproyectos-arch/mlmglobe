import type { Lang } from "@/lib/public/i18n";

const en = {
  gr_title: "Publicly Reported Revenue Ranking", gr_sub: "This ranking compares consolidated FY2025 revenue for direct selling companies whose annual results are available in SEC filings (10-K) and reported in USD. No estimates are included. It is not a comprehensive ranking of the global direct selling industry and does not represent the full MLMGlobe universe. Companies without comparable USD figures are excluded.",
  gr_count: (n: number, y: number | string) => `${n} ${n === 1 ? "company" : "companies"} with documented ${y} revenue data`,
  gr_none: "No revenue data has been published yet. Companies appear only after documented revenue passes review.",
  im_title: "MLMGlobe Industry Moves", im_sub: "Verified corporate developments across the global direct selling industry.",
  im_none: "No verified industry moves in the last 30 days.", im_window: "Last 30 days · newest first",
  mo_title: "MLMGlobe Momentum", mo_status: "Baseline Data Collection",
  mo_text: "We are building longitudinal datasets across financial, digital, search, social and corporate activity signals before publishing the MLMGlobe Momentum ranking.",
  meth_title: "Rankings methodology", meth_link: "Methodology", all: "All documented", sec: "SEC filers", all_cats: "All",
  rank: "Rank", company: "Company", rev_usd: "Revenue (USD)", rev_rep: "Reported revenue", growth: "Growth", status: "Data status", source: "Source", revenue: "Revenue",
  fy: "Fiscal year", sec_filed: "SEC Filed", filing: "Filing", view_source: "Source", new: "NEW",
  statuses: { verified: "Verified", officially_reported: "Officially Reported", industry_reported: "Industry Reported", not_eligible: "Not eligible" } as Record<string, string>,
  cats: { expansion: "Expansion", leadership: "Leadership", ma: "M&A", partnerships: "Partnerships", products: "Products", operations: "Operations", regulatory: "Regulatory" } as Record<string, string>,
  fin_title: "Financials", latest_rev: "Latest reported revenue", gr_rank: "Global Revenue rank",
  corr_title: "Request a correction", corr_field: "Field or figure", corr_old: "Current value", corr_new: "Proposed value", corr_evidence: "Evidence link",
  corr_name: "Your name", corr_email: "Email", corr_send: "Send request", corr_ok: "Thank you. Your request will be reviewed; it does not change published data automatically.", corr_off: "Correction requests open once the privacy policy is published.", consent: "I agree to the privacy policy.",
  sources: (n: number) => `${n} ${n === 1 ? "source" : "sources"}`,
};
const es: typeof en = {
  gr_title: "Ranking de ingresos públicamente reportados", gr_sub: "Este ranking compara los ingresos consolidados FY2025 de compañías de venta directa cuyos resultados anuales están disponibles en documentos presentados ante la SEC (10-K) y reportados en USD. No incluye estimaciones. No es un ranking completo de la industria global de venta directa ni representa el universo completo de MLMGlobe. Se excluyen las compañías que no cuentan con cifras comparables en USD.",
  gr_count: (n, y) => `${n} ${n === 1 ? "compañía" : "compañías"} con ingresos ${y} documentados`,
  gr_none: "Aún no se han publicado datos de ingresos. Las compañías aparecen solo cuando sus ingresos documentados superan la revisión.",
  im_title: "MLMGlobe Movimientos de la Industria", im_sub: "Novedades corporativas verificadas en la industria global de la venta directa.",
  im_none: "No hay movimientos verificados en los últimos 30 días.", im_window: "Últimos 30 días · más recientes primero",
  mo_title: "MLMGlobe Momentum", mo_status: "Recopilación de datos base",
  mo_text: "Estamos construyendo series históricas de señales financieras, digitales, de búsqueda, sociales y de actividad corporativa antes de publicar el ranking MLMGlobe Momentum.",
  meth_title: "Metodología de los rankings", meth_link: "Metodología", all: "Todos los documentados", sec: "Reportan a la SEC", all_cats: "Todas",
  rank: "Puesto", company: "Compañía", rev_usd: "Ingresos (USD)", rev_rep: "Ingresos reportados", growth: "Crecimiento", status: "Estado del dato", source: "Fuente", revenue: "Ingresos",
  fy: "Ejercicio fiscal", sec_filed: "Presentado ante la SEC", filing: "Documento", view_source: "Fuente", new: "NUEVO",
  statuses: { verified: "Verificado", officially_reported: "Reportado oficialmente", industry_reported: "Reportado por la industria", not_eligible: "No elegible" },
  cats: { expansion: "Expansión", leadership: "Liderazgo", ma: "Fusiones y adquisiciones", partnerships: "Alianzas", products: "Productos", operations: "Operaciones", regulatory: "Regulación" },
  fin_title: "Finanzas", latest_rev: "Últimos ingresos reportados", gr_rank: "Puesto en Ingresos Globales",
  corr_title: "Solicitar una corrección", corr_field: "Campo o cifra", corr_old: "Valor actual", corr_new: "Valor propuesto", corr_evidence: "Enlace a la evidencia",
  corr_name: "Tu nombre", corr_email: "Correo", corr_send: "Enviar solicitud", corr_ok: "Gracias. Revisaremos tu solicitud; no modifica automáticamente los datos publicados.", corr_off: "Las solicitudes de corrección se abrirán cuando se publique la política de privacidad.", consent: "Acepto la política de privacidad.",
  sources: (n) => `${n} ${n === 1 ? "fuente" : "fuentes"}`,
};
export const rt = (l: Lang) => (l === "es" ? es : en);

export const fmtMoney = (v: number | null | undefined, cur = "USD", lang: Lang = "en") => {
  if (v == null) return "—";
  const n = Number(v);
  const loc = lang === "es" ? "es" : "en";
  const abs = Math.abs(n);
  const [d, s] = abs >= 1e9 ? [1e9, "B"] : abs >= 1e6 ? [1e6, "M"] : [1, ""];
  return `${cur === "USD" ? "US$" : cur + " "}${(n / d).toLocaleString(loc, { maximumFractionDigits: d === 1 ? 0 : 2 })}${s}`;
};
export const fmtGrowth = (g: number | null | undefined) => (g == null ? "—" : `${g > 0 ? "+" : ""}${Number(g).toFixed(1)}%`);
