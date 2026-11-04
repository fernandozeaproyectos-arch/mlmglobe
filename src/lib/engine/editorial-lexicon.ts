// Controlled editorial glossary. Each entry is a complete grammatical construction,
// not a list of interchangeable verbs. Placeholders contain source-backed slots only.
import { DETAIL_LEXICON } from "./detail-lexicon";
export type Language = "en" | "es" | "pt";
export const LEXICON = {
  ...DETAIL_LEXICON,
  recognition: {
    en: ["{subject} received the {award} for {product}", "{product}, from {subject}, received the {award}", "The {award} was awarded to {product}, from {subject}"],
    es: ["{subject} recibió el sello {award} para {product}", "{product}, de {subject}, recibió el sello {award}", "El sello {award} fue concedido a {product}, de {subject}"],
    pt: ["{subject} recebeu o selo {award} para {product}", "{product}, da {subject}, recebeu o selo {award}", "O selo {award} foi concedido a {product}, da {subject}"],
  },
  recognized_products: {
    en: ["{product} is among {count} products from {subject} approved by {institution}", "{institution} has approved {count} {subject} products, including {product}", "{subject} has {count} products approved by {institution}, among them {product}"],
    es: ["{product} figura entre {count} productos de {subject} aprobados por {institution}", "{institution} ha aprobado {count} productos de {subject}, entre ellos {product}", "{subject} cuenta con {count} productos aprobados por {institution}, incluido {product}"],
    pt: ["{product} está entre {count} produtos de {subject} aprovados por {institution}", "{institution} aprovou {count} produtos de {subject}, entre eles {product}", "{subject} tem {count} produtos aprovados por {institution}, incluindo {product}"],
  },
  announced_launch: {
    en: [
      "{subject} announced the launch of {product}",
      "{subject} issued a launch announcement for {product}",
      "{product} was the subject of a launch announcement by {subject}",
    ],
    es: [
      "{subject} anunció el lanzamiento de {product}",
      "{subject} dio a conocer el lanzamiento de {product}",
      "{product} fue objeto de un anuncio de lanzamiento por parte de {subject}",
    ],
    pt: [
      "{subject} anunciou o lançamento de {product}",
      "{subject} divulgou o lançamento de {product}",
      "{product} foi tema de um anúncio de lançamento por {subject}",
    ],
  },
  launch_inspiration: {
    en: [
      "The launch announcement describes {product} as {inspiration}",
      "The announcement presents {product} as {inspiration}",
      "The description of {product} in the announcement is {inspiration}",
    ],
    es: [
      "El anuncio de lanzamiento describe {product} como {inspiration}",
      "El anuncio presenta {product} como {inspiration}",
      "La descripción de {product} en el anuncio es {inspiration}",
    ],
    pt: [
      "O anúncio de lançamento descreve {product} como {inspiration}",
      "O anúncio apresenta {product} como {inspiration}",
      "A descrição de {product} no anúncio é {inspiration}",
    ],
  },
  partnership_purpose: {
    en: [
      "The partnership's stated purpose is {purpose}",
      "The stated aim of the partnership is {purpose}",
      "The partnership has the stated objective {purpose}",
    ],
    es: [
      "La finalidad comunicada para la alianza es {purpose}",
      "El objetivo declarado de la alianza es {purpose}",
      "La alianza tiene como propósito declarado {purpose}",
    ],
    pt: [
      "A finalidade informada para a parceria é {purpose}",
      "O objetivo declarado da parceria é {purpose}",
      "A parceria tem como propósito declarado {purpose}",
    ],
  },
  appointment: {
    en: [
      "{subject} appointed {person} as {role}",
      "{person} was appointed as {role} by {subject}",
      "{subject} named {person} to the position of {role}",
    ],
    es: [
      "{subject} nombró a {person} para el cargo de {role}",
      "{person} recibió el nombramiento de {subject} para el cargo de {role}",
      "{subject} designó a {person} para ocupar el cargo de {role}",
    ],
    pt: [
      "{subject} nomeou {person} para o cargo de {role}",
      "{person} recebeu a nomeação de {subject} para o cargo de {role}",
      "{subject} designou {person} para ocupar o cargo de {role}",
    ],
  },
  partnership: {
    en: [
      "{subject} entered into a partnership with {partner}",
      "{subject} and {partner} formed a partnership",
      "{subject} partnered with {partner}",
    ],
    es: [
      "{subject} estableció una alianza con {partner}",
      "{subject} y {partner} formalizaron una alianza",
      "{subject} se asoció con {partner}",
    ],
    pt: [
      "{subject} estabeleceu uma parceria com {partner}",
      "{subject} e {partner} firmaram uma parceria",
      "{subject} firmou uma parceria com {partner}",
    ],
  },
  launch: {
    en: [
      "{subject} launched {product}",
      "{product} was launched by {subject}",
      "{subject} carried out the launch of {product}",
    ],
    es: [
      "{subject} lanzó {product}",
      "{product} fue objeto de un lanzamiento por parte de {subject}",
      "{subject} realizó el lanzamiento de {product}",
    ],
    pt: [
      "{subject} lançou {product}",
      "{product} teve seu lançamento realizado por {subject}",
      "{subject} realizou o lançamento de {product}",
    ],
  },
  expansion: {
    en: [
      "{subject} expanded operations into {place}",
      "{subject} extended its operations to {place}",
      "{subject} carried out an expansion of operations into {place}",
    ],
    es: [
      "{subject} amplió sus operaciones a {place}",
      "{subject} extendió sus operaciones a {place}",
      "{subject} llevó a cabo una expansión de operaciones a {place}",
    ],
    pt: [
      "{subject} expandiu suas operações para {place}",
      "{subject} ampliou suas operações para {place}",
      "{subject} realizou uma expansão de operações para {place}",
    ],
  },
  entry: {
    en: [
      "{subject} entered the market in {place}",
      "{subject} made its market entry in {place}",
      "{subject} entered {place}'s market",
    ],
    es: [
      "{subject} ingresó al mercado de {place}",
      "{subject} realizó su entrada en el mercado de {place}",
      "{subject} entró en el mercado de {place}",
    ],
    pt: [
      "{subject} entrou no mercado de {place}",
      "{subject} realizou sua entrada no mercado de {place}",
      "{subject} ingressou no mercado de {place}",
    ],
  },
  acquisition: {
    en: [
      "{subject} acquired {target}",
      "{target} was acquired by {subject}",
      "{subject} carried out the acquisition of {target}",
    ],
    es: [
      "{subject} adquirió {target}",
      "{target} fue adquirida por {subject}",
      "{subject} realizó la adquisición de {target}",
    ],
    pt: [
      "{subject} adquiriu {target}",
      "{target} foi adquirida por {subject}",
      "{subject} realizou a aquisição de {target}",
    ],
  },
  event: {
    en: [
      "{subject} hosted {event}",
      "{event} was hosted by {subject}",
      "{subject} acted as host for {event}",
    ],
    es: [
      "{subject} fue anfitrión de {event}",
      "{event} tuvo como anfitrión a {subject}",
      "{subject} ejerció como anfitrión de {event}",
    ],
    pt: [
      "{subject} foi anfitrião de {event}",
      "{event} teve {subject} como anfitrião",
      "{subject} atuou como anfitrião de {event}",
    ],
  },
  scheduled_event: {
    en: [
      "{subject} will host {event}",
      "{event} will be hosted by {subject}",
      "{subject} is scheduled to host {event}",
    ],
    es: [
      "{subject} será anfitrión de {event}",
      "{event} tendrá como anfitrión a {subject}",
      "{subject} tiene previsto ejercer como anfitrión de {event}",
    ],
    pt: [
      "{subject} será anfitrião de {event}",
      "{event} terá {subject} como anfitrião",
      "{subject} está programada para sediar {event}",
    ],
  },
  employees: {
    en: [
      "{subject} has {count} employees",
      "{subject}'s workforce numbers {count} employees",
      "{subject} has a workforce of {count} employees",
    ],
    es: [
      "{subject} cuenta con {count} empleados",
      "La plantilla de {subject} está integrada por {count} empleados",
      "{subject} tiene una plantilla de {count} empleados",
    ],
    pt: [
      "{subject} conta com {count} funcionários",
      "O quadro de {subject} é composto por {count} funcionários",
      "{subject} tem um quadro de {count} funcionários",
    ],
  },
  markets: {
    en: [
      "{subject} operates in {count} markets",
      "{subject} has operations in {count} markets",
      "{subject}'s operations cover {count} markets",
    ],
    es: [
      "{subject} opera en {count} mercados",
      "{subject} tiene operaciones en {count} mercados",
      "Las operaciones de {subject} abarcan {count} mercados",
    ],
    pt: [
      "{subject} opera em {count} mercados",
      "{subject} tem operações em {count} mercados",
      "As operações de {subject} abrangem {count} mercados",
    ],
  },
  countries: {
    en: [
      "{subject} operates in {count} countries",
      "{subject} has operations in {count} countries",
      "{subject}'s operations cover {count} countries",
    ],
    es: [
      "{subject} opera en {count} países",
      "{subject} tiene operaciones en {count} países",
      "Las operaciones de {subject} abarcan {count} países",
    ],
    pt: [
      "{subject} opera em {count} países",
      "{subject} tem operações em {count} países",
      "As operações de {subject} abrangem {count} países",
    ],
  },
  effective: {
    en: [
      "The appointment takes effect on {date}",
      "The appointment's effective date is {date}",
      "The appointment becomes effective on {date}",
    ],
    es: [
      "El nombramiento entra en vigor el {date}",
      "La fecha de entrada en vigor del nombramiento es el {date}",
      "El nombramiento se hace efectivo el {date}",
    ],
    pt: [
      "A nomeação entra em vigor em {date}",
      "A data de início da nomeação é {date}",
      "A nomeação passa a vigorar em {date}",
    ],
  },
} as const;

export type FactKind = keyof typeof LEXICON;
export const ATTRIBUTION: Record<Language, readonly string[]> = {
  en: [
    "According to {source}, {clause}.",
    "As reported by {source}, {clause}.",
    "In {source}'s account, {clause}.",
    "The report from {source} states that {clause}.",
  ],
  es: [
    "Según {source}, {clause}.",
    "De acuerdo con {source}, {clause}.",
    "La información de {source} señala que {clause}.",
    "Conforme a lo publicado por {source}, {clause}.",
  ],
  pt: [
    "Segundo {source}, {clause}.",
    "De acordo com {source}, {clause}.",
    "A informação de {source} indica que {clause}.",
    "Conforme publicado por {source}, {clause}.",
  ],
};

// Explicit equivalents only; an unknown place blocks localization instead of guessing.
export const PLACES: Record<string, [string, string]> = {
  "United States": ["Estados Unidos", "Estados Unidos"],
  "United Kingdom": ["Reino Unido", "Reino Unido"],
  Mexico: ["México", "México"],
  Brazil: ["Brasil", "Brasil"],
  Colombia: ["Colombia", "Colômbia"],
  Peru: ["Perú", "Peru"],
  Chile: ["Chile", "Chile"],
  Argentina: ["Argentina", "Argentina"],
  Canada: ["Canadá", "Canadá"],
  Spain: ["España", "Espanha"],
  Portugal: ["Portugal", "Portugal"],
  Germany: ["Alemania", "Alemanha"],
  France: ["Francia", "França"],
  Italy: ["Italia", "Itália"],
  Japan: ["Japón", "Japão"],
  China: ["China", "China"],
  India: ["India", "Índia"],
  Vietnam: ["Vietnam", "Vietnã"],
  Indonesia: ["Indonesia", "Indonésia"],
  Malaysia: ["Malasia", "Malásia"],
  Philippines: ["Filipinas", "Filipinas"],
  Thailand: ["Tailandia", "Tailândia"],
  Australia: ["Australia", "Austrália"],
  "South Korea": ["Corea del Sur", "Coreia do Sul"],
  Taiwan: ["Taiwán", "Taiwan"],
  Poland: ["Polonia", "Polônia"],
};

/** Stable variety per story/language; reruns never reshuffle or fabricate facts. */
export function variant(seed: string, length: number) {
  let hash = 2166136261;
  for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0) % length;
}
export const fill = (template: string, slots: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => {
    if (!(key in slots)) throw new Error(`Missing editorial slot: ${key}`);
    return slots[key]!;
  });
