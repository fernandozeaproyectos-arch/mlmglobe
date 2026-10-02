/** Central typed route and locale contract for the public site. All translated URL segments live here. */
export type Lang = "en" | "es" | "pt";
export const LANGS: Lang[] = ["en", "es", "pt"];
export const isLang = (v: string): v is Lang => v === "en" || v === "es" || v === "pt";
export const LANG_LABEL: Record<Lang, string> = { en: "English", es: "Español", pt: "Português" };
/** Reference data (countries, topics, rankings…) exists in English and Spanish; Portuguese uses the English values. */
export const dataLang = (l: Lang): "en" | "es" => (l === "es" ? "es" : "en");

export type Section =
  | "news" | "companies" | "people" | "markets" | "rankings" | "data" | "partner" | "search" | "authors"
  | "about" | "editorial-policy" | "sources-verification" | "corrections-policy" | "partner-policy"
  | "contact" | "newsletter" | "privacy" | "terms" | "analysis" | "resources";

export const SEGMENTS: Record<Section, Record<Lang, string>> = {
  news: { en: "news", es: "noticias", pt: "noticias" },
  companies: { en: "companies", es: "companias", pt: "empresas" },
  people: { en: "people", es: "personas", pt: "pessoas" },
  markets: { en: "markets", es: "mercados", pt: "mercados" },
  rankings: { en: "rankings", es: "rankings", pt: "rankings" },
  data: { en: "data", es: "datos", pt: "dados" },
  partner: { en: "partner", es: "partner", pt: "parceiros" },
  search: { en: "search", es: "buscar", pt: "buscar" },
  authors: { en: "authors", es: "autores", pt: "autores" },
  about: { en: "about", es: "acerca-de", pt: "sobre" },
  "editorial-policy": { en: "editorial-policy", es: "politica-editorial", pt: "politica-editorial" },
  "sources-verification": { en: "sources-and-verification", es: "fuentes-y-verificacion", pt: "fontes-e-verificacao" },
  "corrections-policy": { en: "corrections-policy", es: "politica-de-correcciones", pt: "politica-de-correcoes" },
  "partner-policy": { en: "partner-policy", es: "politica-de-contenido-partner", pt: "politica-de-conteudo-de-parceiros" },
  contact: { en: "contact", es: "contacto", pt: "contato" },
  newsletter: { en: "newsletter", es: "boletin", pt: "newsletter" },
  privacy: { en: "privacy", es: "privacidad", pt: "privacidade" },
  terms: { en: "terms", es: "terminos", pt: "termos" },
  analysis: { en: "analysis", es: "analisis", pt: "analise" },
  resources: { en: "resources", es: "recursos", pt: "recursos" },
};

/** Sections that accept a /<slug> detail page. */
export const DETAIL_SECTIONS: Section[] = ["news", "companies", "people", "markets", "data", "partner", "authors"];

/** Same section/slug in every other language. */
export function othersFor(lang: Lang, fn: (l: Lang) => string | null | undefined): Partial<Record<Lang, string>> {
  const o: Partial<Record<Lang, string>> = {};
  for (const l of LANGS) if (l !== lang) { const v = fn(l); if (v) o[l] = v; }
  return o;
}

export function sectionFromSegment(lang: Lang, seg: string): Section | null {
  for (const [k, v] of Object.entries(SEGMENTS)) if (v[lang] === seg) return k as Section;
  return null;
}

export function path(lang: Lang, section?: Section, slug?: string) {
  if (!section) return `/${lang}`;
  return `/${lang}/${SEGMENTS[section][lang]}${slug ? `/${slug}` : ""}`;
}

export const INSTITUTIONAL: Section[] = [
  "about", "editorial-policy", "sources-verification", "corrections-policy", "partner-policy", "contact", "privacy", "terms",
];
export const PAGE_KEY: Partial<Record<Section, string>> = {
  about: "about", "editorial-policy": "editorial_policy", "sources-verification": "sources_verification",
  "corrections-policy": "corrections_policy", "partner-policy": "partner_policy", contact: "contact", privacy: "privacy", terms: "terms",
};

export const PRIMARY_NAV: (Section | "home")[] = ["home", "news", "companies", "people", "rankings", "markets"];

const L = {
  en: {
    home: "Home", news: "News", companies: "Companies", people: "People", rankings: "Rankings", markets: "Markets",
    data: "Data", partner: "Partner", search: "Search", authors: "Authors", about: "About", "editorial-policy": "Editorial Policy",
    "sources-verification": "Sources and Verification", "corrections-policy": "Corrections Policy", "partner-policy": "Partner Policy",
    contact: "Contact", newsletter: "Newsletter", privacy: "Privacy", terms: "Terms", analysis: "Analysis", resources: "Resources",
    descriptor: "Direct Selling News & Intelligence",
    publication: "MLM Globe is an independent digital publication covering the global direct selling and network marketing industry.",
    about_text: "MLM Globe is an independent digital publication covering the global direct selling and network marketing industry. It publishes verified news, company and people profiles, market information, rankings and data products designed to help readers understand the industry with clearer sources and context.",
    skip: "Skip to content", menu: "Menu", close: "Close", language: "Language", other_lang: "Español",
    partner_content: "Partner Content", sponsored: "Sponsored Placement",
    partner_disclosure: "This content was produced or published as part of a commercial relationship with MLM Globe. It is not editorial coverage.",
    latest: "Latest News", focus: "Companies in Focus", people_field: "People and Field Leadership", rankings_data: "Rankings and Data",
    coming_soon: "Coming soon", read_more: "Read the story", empty_text: "Coverage appears here as soon as it has been verified and published.",
    home_empty_title: "Independent, verified coverage of the global direct selling industry.", home_empty_text: "Our first stories are going through editorial review. Explore companies, markets and our standards in the meantime.",
    partner_cta_title: "Work with MLM Globe", partner_cta_text: "Reach decision-makers across direct selling through clearly labelled Partner Content, kept separate from our editorial coverage.", partner_cta_btn: "Partner inquiries",
    error_title: "This page didn't load", error_text: "Something went wrong on our side. Please try again in a moment.", retry: "Try again", search_hint: "Search news, companies, people and markets", how_we_work: "How we work", rankings_soon_text: "MLM Globe is preparing evidence-based rankings and data products.",
    by: "By", published: "Published", updated: "Updated", sources: "Sources", corrections: "Corrections", related: "Related coverage",
    read_in: "Also available in", share: "Share", evidence: "Evidence and sources", last_reviewed: "Last reviewed",
    origin: "Origin", founded: "Founded", category: "Category", status: "Status", parent: "Parent company", website: "Official website",
    legal_name: "Legal name", trade_name: "Trade name", operations: "Market operations", current_people: "People",
    coverage: "Coverage", appearances: "Ranking appearances", roles: "Roles and affiliations", links: "Links",
    no_results: "No results.", nothing_yet: "Nothing has been published here yet.", prev: "Previous", next: "Next", page: "Page",
    search_label: "Search MLM Globe", search_btn: "Search", all_types: "All types", type_article: "Article", type_company: "Company",
    type_person: "Person", type_market: "Market", query_short: "Enter at least 2 characters.",
    newsletter_title: "The MLM Globe newsletter", newsletter_text: "Verified direct selling news from the English edition.",
    email: "Email", consent: "I agree to receive the MLM Globe newsletter and accept the Privacy notice.", subscribe: "Subscribe",
    forms_disabled: "Sign-up opens once our Privacy notice is published.", thanks: "Thank you. Your request has been recorded.",
    form_error: "We could not record the request. Please check the fields and try again.",
    inquiry_title: "Partner inquiry", name: "Name", work_email: "Work email", organization: "Organization", country: "Country (optional)",
    interest: "Interest", message: "Message", send: "Send inquiry",
    partner_intro: "Partner Content is commercial content published by MLM Globe on behalf of companies and organisations. It is always labelled and kept separate from editorial coverage.",
    partner_rules: "Payment never buys editorial coverage, changes neutral company or person profiles, or affects rankings and data.",
    formats: "Available formats", partner_archive: "Published Partner Content", not_found: "Page not found",
    not_found_text: "The page you're looking for doesn't exist or is no longer public.", go_home: "Go to the homepage",
    footer_contact: "Contact", entry: "Entry", exit: "Exit", methodology: "Methodology", position: "Position", score: "Score",
    breakdown: "Metric breakdown", weight: "Weight", contribution: "Contribution", value: "Value", cutoff: "Cutoff date",
    all: "All", topic: "Topic", format: "Format", filter: "Filter", policy_pending: "This page is being prepared and will be published after review.",
    person_types: { executive: "Executive", founder: "Founder", field_leader: "Field leader", distributor: "Distributor", specialist: "Specialist", other: "Other" },
    formats_map: { brief: "Brief", news: "News", analysis: "Analysis", interview: "Interview", profile: "Profile", release: "Release" },
    partner_types: { sponsored_article: "Sponsored article", sponsored_interview: "Sponsored interview", press_release_distribution: "Press release distribution", company_profile: "Company profile", event_coverage: "Event coverage" },
    market_status: { operating: "Operating", announced: "Announced", pre_launch: "Pre-launch", withdrawn: "Withdrawn" },
    company_status: { active: "Active", suspended: "Suspended", closed: "Closed", acquired: "Acquired" },
  },
  es: {
    home: "Inicio", news: "Noticias", companies: "Compañías", people: "Personas", rankings: "Rankings", markets: "Mercados",
    data: "Datos", partner: "Partner", search: "Buscar", authors: "Autores", about: "Acerca de", "editorial-policy": "Política editorial",
    "sources-verification": "Fuentes y verificación", "corrections-policy": "Política de correcciones", "partner-policy": "Política de contenido Partner",
    contact: "Contacto", newsletter: "Boletín", privacy: "Privacidad", terms: "Términos", analysis: "Análisis", resources: "Recursos",
    descriptor: "Noticias e inteligencia de venta directa",
    publication: "MLM Globe es una publicación digital independiente que cubre la industria global de la venta directa y el marketing multinivel.",
    about_text: "MLM Globe es una publicación digital independiente que cubre la industria global de la venta directa y el marketing multinivel. Publica noticias verificadas, perfiles de compañías y personas, información de mercados, rankings y productos de datos pensados para ayudar a los lectores a entender la industria con fuentes y contexto más claros.",
    skip: "Saltar al contenido", menu: "Menú", close: "Cerrar", language: "Idioma", other_lang: "English",
    partner_content: "Contenido Partner", sponsored: "Espacio patrocinado",
    partner_disclosure: "Este contenido se produjo o publicó como parte de una relación comercial con MLM Globe. No es cobertura editorial.",
    latest: "Últimas noticias", focus: "Compañías destacadas", people_field: "Personas y liderazgo de campo", rankings_data: "Rankings y datos",
    coming_soon: "Próximamente", read_more: "Leer la historia", empty_text: "La cobertura aparecerá aquí en cuanto se verifique y publique.",
    home_empty_title: "Cobertura independiente y verificada de la industria global de la venta directa.", home_empty_text: "Nuestras primeras historias están en revisión editorial. Mientras tanto, explora compañías, mercados y nuestros estándares.",
    partner_cta_title: "Trabaja con MLM Globe", partner_cta_text: "Llega a quienes deciden en la venta directa con Contenido Partner claramente etiquetado y separado de nuestra cobertura editorial.", partner_cta_btn: "Consultas partner",
    error_title: "Esta página no cargó", error_text: "Algo falló de nuestro lado. Inténtalo de nuevo en un momento.", retry: "Reintentar", search_hint: "Busca noticias, compañías, personas y mercados", how_we_work: "Cómo trabajamos", rankings_soon_text: "MLM Globe prepara rankings y productos de datos basados en evidencia.",
    by: "Por", published: "Publicado", updated: "Actualizado", sources: "Fuentes", corrections: "Correcciones", related: "Cobertura relacionada",
    read_in: "También disponible en", share: "Compartir", evidence: "Evidencia y fuentes", last_reviewed: "Última revisión",
    origin: "Origen", founded: "Fundación", category: "Categoría", status: "Estado", parent: "Empresa matriz", website: "Sitio oficial",
    legal_name: "Razón social", trade_name: "Nombre comercial", operations: "Operaciones por mercado", current_people: "Personas",
    coverage: "Cobertura", appearances: "Apariciones en rankings", roles: "Cargos y vínculos", links: "Enlaces",
    no_results: "Sin resultados.", nothing_yet: "Todavía no se ha publicado nada aquí.", prev: "Anterior", next: "Siguiente", page: "Página",
    search_label: "Buscar en MLM Globe", search_btn: "Buscar", all_types: "Todos los tipos", type_article: "Artículo", type_company: "Compañía",
    type_person: "Persona", type_market: "Mercado", query_short: "Escribe al menos 2 caracteres.",
    newsletter_title: "El boletín de MLM Globe", newsletter_text: "Noticias verificadas de venta directa de la edición en español.",
    email: "Correo electrónico", consent: "Acepto recibir el boletín de MLM Globe y el aviso de Privacidad.", subscribe: "Suscribirme",
    forms_disabled: "La suscripción se abrirá cuando publiquemos nuestro aviso de Privacidad.", thanks: "Gracias. Hemos registrado tu solicitud.",
    form_error: "No pudimos registrar la solicitud. Revisa los campos e inténtalo de nuevo.",
    inquiry_title: "Consulta Partner", name: "Nombre", work_email: "Correo de trabajo", organization: "Organización", country: "País (opcional)",
    interest: "Interés", message: "Mensaje", send: "Enviar consulta",
    partner_intro: "El Contenido Partner es contenido comercial que MLM Globe publica en nombre de compañías y organizaciones. Siempre está etiquetado y separado de la cobertura editorial.",
    partner_rules: "Un pago nunca compra cobertura editorial, ni modifica perfiles neutrales de compañías o personas, ni afecta rankings y datos.",
    formats: "Formatos disponibles", partner_archive: "Contenido Partner publicado", not_found: "Página no encontrada",
    not_found_text: "La página que buscas no existe o ya no es pública.", go_home: "Ir a la portada",
    footer_contact: "Contacto", entry: "Entrada", exit: "Salida", methodology: "Metodología", position: "Posición", score: "Puntuación",
    breakdown: "Desglose de métricas", weight: "Peso", contribution: "Contribución", value: "Valor", cutoff: "Fecha de corte",
    all: "Todos", topic: "Tema", format: "Formato", filter: "Filtrar", policy_pending: "Esta página se está preparando y se publicará tras su revisión.",
    person_types: { executive: "Ejecutivo", founder: "Fundador", field_leader: "Líder de campo", distributor: "Distribuidor", specialist: "Especialista", other: "Otro" },
    formats_map: { brief: "Breve", news: "Noticia", analysis: "Análisis", interview: "Entrevista", profile: "Perfil", release: "Comunicado" },
    partner_types: { sponsored_article: "Artículo patrocinado", sponsored_interview: "Entrevista patrocinada", press_release_distribution: "Distribución de comunicados", company_profile: "Perfil de compañía", event_coverage: "Cobertura de eventos" },
    market_status: { operating: "En operación", announced: "Anunciado", pre_launch: "Prelanzamiento", withdrawn: "Retirado" },
    company_status: { active: "Activa", suspended: "Suspendida", closed: "Cerrada", acquired: "Adquirida" },
  },
  pt: {
    home: "Início", news: "Notícias", companies: "Empresas", people: "Pessoas", rankings: "Rankings", markets: "Mercados",
    data: "Dados", partner: "Parceiros", search: "Buscar", authors: "Autores", about: "Sobre", "editorial-policy": "Política editorial",
    "sources-verification": "Fontes e verificação", "corrections-policy": "Política de correções", "partner-policy": "Política de conteúdo de parceiros",
    contact: "Contato", newsletter: "Newsletter", privacy: "Privacidade", terms: "Termos", analysis: "Análise", resources: "Recursos",
    descriptor: "Notícias e inteligência de venda direta",
    publication: "MLM Globe é uma publicação digital independente que cobre a indústria global de venda direta e marketing multinível.",
    about_text: "MLM Globe é uma publicação digital independente que cobre a indústria global de venda direta e marketing multinível. Publica notícias verificadas, perfis de empresas e pessoas, informações de mercado, rankings e produtos de dados pensados para ajudar os leitores a entender a indústria com fontes e contexto mais claros.",
    skip: "Pular para o conteúdo", menu: "Menu", close: "Fechar", language: "Idioma", other_lang: "Português",
    partner_content: "Conteúdo de parceiro", sponsored: "Espaço patrocinado",
    partner_disclosure: "Este conteúdo foi produzido ou publicado como parte de uma relação comercial com a MLM Globe. Não é cobertura editorial.",
    latest: "Últimas notícias", focus: "Empresas em destaque", people_field: "Pessoas e liderança de campo", rankings_data: "Rankings e dados",
    coming_soon: "Em breve", read_more: "Ler a matéria", empty_text: "A cobertura aparecerá aqui assim que for verificada e publicada.",
    home_empty_title: "Cobertura independente e verificada da indústria global de venda direta.", home_empty_text: "Nossas primeiras matérias estão em revisão editorial. Enquanto isso, explore empresas, mercados e nossos padrões.",
    partner_cta_title: "Trabalhe com a MLM Globe", partner_cta_text: "Alcance quem decide na venda direta com Conteúdo de parceiro claramente identificado e separado da nossa cobertura editorial.", partner_cta_btn: "Contato comercial",
    error_title: "Esta página não carregou", error_text: "Algo deu errado do nosso lado. Tente novamente em instantes.", retry: "Tentar novamente", search_hint: "Busque notícias, empresas, pessoas e mercados", how_we_work: "Como trabalhamos", rankings_soon_text: "A MLM Globe está preparando rankings e produtos de dados baseados em evidências.",
    by: "Por", published: "Publicado", updated: "Atualizado", sources: "Fontes", corrections: "Correções", related: "Cobertura relacionada",
    read_in: "Também disponível em", share: "Compartilhar", evidence: "Evidências e fontes", last_reviewed: "Última revisão",
    origin: "Origem", founded: "Fundação", category: "Categoria", status: "Situação", parent: "Empresa controladora", website: "Site oficial",
    legal_name: "Razão social", trade_name: "Nome comercial", operations: "Operações por mercado", current_people: "Pessoas",
    coverage: "Cobertura", appearances: "Participações em rankings", roles: "Cargos e vínculos", links: "Links",
    no_results: "Nenhum resultado.", nothing_yet: "Nada foi publicado aqui ainda.", prev: "Anterior", next: "Próxima", page: "Página",
    search_label: "Buscar na MLM Globe", search_btn: "Buscar", all_types: "Todos os tipos", type_article: "Matéria", type_company: "Empresa",
    type_person: "Pessoa", type_market: "Mercado", query_short: "Digite pelo menos 2 caracteres.",
    newsletter_title: "A newsletter da MLM Globe", newsletter_text: "Notícias verificadas de venda direta da edição em português.",
    email: "E-mail", consent: "Aceito receber a newsletter da MLM Globe e o aviso de Privacidade.", subscribe: "Inscrever-me",
    forms_disabled: "As inscrições serão abertas quando publicarmos nosso aviso de Privacidade.", thanks: "Obrigado. Registramos sua solicitação.",
    form_error: "Não conseguimos registrar a solicitação. Verifique os campos e tente novamente.",
    inquiry_title: "Contato comercial", name: "Nome", work_email: "E-mail profissional", organization: "Organização", country: "País (opcional)",
    interest: "Interesse", message: "Mensagem", send: "Enviar",
    partner_intro: "Conteúdo de parceiro é conteúdo comercial publicado pela MLM Globe em nome de empresas e organizações. É sempre identificado e mantido separado da cobertura editorial.",
    partner_rules: "Um pagamento nunca compra cobertura editorial, nem altera perfis neutros de empresas ou pessoas, nem afeta rankings e dados.",
    formats: "Formatos disponíveis", partner_archive: "Conteúdo de parceiro publicado", not_found: "Página não encontrada",
    not_found_text: "A página que você procura não existe ou não é mais pública.", go_home: "Ir para a página inicial",
    footer_contact: "Contato", entry: "Entrada", exit: "Saída", methodology: "Metodologia", position: "Posição", score: "Pontuação",
    breakdown: "Detalhamento das métricas", weight: "Peso", contribution: "Contribuição", value: "Valor", cutoff: "Data de corte",
    all: "Todos", topic: "Tema", format: "Formato", filter: "Filtrar", policy_pending: "Esta página está sendo preparada e será publicada após revisão.",
    person_types: { executive: "Executivo", founder: "Fundador", field_leader: "Líder de campo", distributor: "Distribuidor", specialist: "Especialista", other: "Outro" },
    formats_map: { brief: "Nota", news: "Notícia", analysis: "Análise", interview: "Entrevista", profile: "Perfil", release: "Comunicado" },
    partner_types: { sponsored_article: "Matéria patrocinada", sponsored_interview: "Entrevista patrocinada", press_release_distribution: "Distribuição de comunicados", company_profile: "Perfil de empresa", event_coverage: "Cobertura de eventos" },
    market_status: { operating: "Em operação", announced: "Anunciado", pre_launch: "Pré-lançamento", withdrawn: "Retirado" },
    company_status: { active: "Ativa", suspended: "Suspensa", closed: "Encerrada", acquired: "Adquirida" },
  },
} as const;

export type Labels = (typeof L)["en"];
export const t = (lang: Lang): Labels => L[lang] as unknown as Labels;

export function fmtDate(d: string | null | undefined, lang: Lang) {
  if (!d) return null;
  return new Date(d).toLocaleDateString(lang === "es" ? "es-ES" : lang === "pt" ? "pt-BR" : "en-GB", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}
