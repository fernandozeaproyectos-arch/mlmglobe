// Pure fact extraction and trilingual rendering. No model, network or credentials.
import type { Draft } from "./grounding";
import { extractDetails } from "./rss-details";
import {
  ATTRIBUTION,
  fill,
  LEXICON,
  PLACES,
  variant,
  type FactKind,
  type Language,
} from "./editorial-lexicon";

type Slots = Partial<
  Record<
    | "subject"
    | "person"
    | "award"
    | "institution"
    | "role"
    | "partner"
    | "product"
    | "inspiration"
    | "purpose"
    | "place"
    | "target"
    | "event"
    | "count"
    | "date"
    | "city"
    | "publication",
    string
  >
>;
export type StructuredFact = { kind: FactKind; slots: Slots; evidence: string };
export type NewsFacts = {
  facts: StructuredFact[];
  publication: string;
  url: string;
  headline: string;
  published: string | null;
};
export type NewsInput = Omit<NewsFacts, "facts"> & { text: string; subjects?: string[] };
export class EditorialHold extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EditorialHold";
  }
}
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NAME =
  "[\\p{Lu}\\p{N}][\\p{L}\\p{N}&'’®™-]*(?: (?:[\\p{Lu}\\p{N}][\\p{L}\\p{N}&'’®™-]*|of|the|and|&)){0,9}";
const DATE =
  "(?:January|February|March|April|May|June|July|August|September|October|November|December) \\d{1,2}(?:, 20\\d{2})?";
const ROLE_EN =
  "Chief (?:Executive|Financial|Operating|Marketing|Technology|Commercial|Strategy|Information|People) Officer|CEO|CFO|COO|President|Vice President|General Manager|Managing Director|Chairman|Chairwoman|Chair";
const ROLE = `(?:${ROLE_EN}|${ROLE_EN.toLowerCase()}|Director Ejecutivo|Directora Ejecutiva|Director General|Directora General|Presidente|Presidenta|Diretor Executivo|Diretora Executiva|Diretor Geral|Diretora Geral)`;
const canonicalPlace = (raw: string) =>
  Object.keys(PLACES).find((name) => name === raw || PLACES[name]?.includes(raw));

/** Complete affirmative clauses only. Unknown grammar/languages stay in review.
 * The caller still requires a full saved source, not an RSS discovery snippet. */
export function extractNewsFacts(input: NewsInput): NewsFacts {
  if (
    /\b(?:not|never|denies|denied|may|might|could|would|plans? to|expects? to|proposed|alleged|no|não|podría|poderia)\b/i.test(
      input.headline,
    )
  ) {
    throw new EditorialHold(
      "RSS_RULES_HEADLINE_MODALITY: qualified or denied headline requires review",
    );
  }
  const inferred = input.headline.match(
    new RegExp(
      `^(${NAME}) (?:(?:has |will )?)(?:appoints?|appointed|names?|named|launches|launched|partners?|partnered|expands?|expanded|enters?|entered|acquires?|acquired|hosts?|hosted|nombra|nombró|designó|nomeou|designou|lanza|lanzó|lançou|amplía|amplió|expandiu|adquiere|adquirió|adquiriu|estableció|firmou|será)\\b`,
      "u",
    ),
  )?.[1];
  const subjects = [
    ...new Set([...(input.subjects ?? []), ...(inferred ? [inferred] : [])]),
  ].filter((s) => s.length >= 3 && s.length <= 100);
  if (!subjects.length)
    throw new EditorialHold("RSS_RULES_NO_SUBJECT: no explicit supported subject");
  const facts: StructuredFact[] = [];
  const seen = new Set<string>();
  const add = (kind: FactKind, slots: Slots, evidence: string) => {
    const key = `${kind}:${JSON.stringify(slots)}`;
    if (!seen.has(key)) {
      seen.add(key);
      facts.push({ kind, slots, evidence });
    }
  };
  const sentences = input.text
    .replace(/\r/g, "")
    .split(/\n+|(?<=[.!?])\s+(?=[\p{Lu}])/u)
    .slice(0, 300);
  for (const raw of sentences) {
    if (facts.length >= 12) break;
    const sentence = raw.replace(/\s+/g, " ").trim();
    if (sentence.length < 15 || sentence.length > 600) continue;
    if (
      /["“”]|\b(?:not|never|denied|alleged|reportedly|may|might|could|would|if|pending|subject to|expects?|plans?|aims?|hopes?|intends?|proposed|rumou?r|guarantee\w*|cure\w*|income|commission\w*)\b/i.test(
        sentence,
      )
    )
      continue;
    // ConsumerLab recognition reports a named third-party seal, never a health or medical benefit.
    const recognition =
      /^(.+?) received the (ConsumerLab Seal of Approval) for its ([\p{Lu}][\p{L}\p{N}-]*)(?: omega-\d+ supplement)?\.$/u.exec(
        sentence,
      );
    if (
      recognition &&
      subjects.some((alias) => ` ${norm(recognition[1]!)} `.includes(` ${norm(alias)} `))
    ) {
      add(
        "recognition",
        { subject: recognition[1]!, award: recognition[2]!, product: recognition[3]! },
        sentence,
      );
      continue;
    }
    const recognitionCount =
      /^([\p{Lu}][\p{L}\p{N}-]*) is one of (one|two|three|four|five|six|seven|eight|nine|ten|\d+) (.+?) products currently approved by (ConsumerLab)\.$/u.exec(
        sentence,
      );
    if (
      recognitionCount &&
      facts.some(
        (fact) =>
          fact.kind === "recognition" &&
          fact.slots.product === recognitionCount[1] &&
          ` ${norm(fact.slots.subject ?? "")} `.includes(` ${norm(recognitionCount[3]!)} `),
      )
    ) {
      add(
        "recognized_products",
        {
          product: recognitionCount[1]!,
          count: recognitionCount[2]!,
          subject: recognitionCount[3]!,
          institution: recognitionCount[4]!,
        },
        sentence,
      );
      continue;
    }
    for (const subject of subjects) {
      const start = `${escapeRe(subject)}(?: Inc\\.| AB| plc| Ltd\\.)? (?:has )?`;
      const match = (tail: string) => new RegExp(`^${start}${tail}\\.$`, "u").exec(sentence);
      let m = match(
        `(?:appointed|named) (${NAME}) as (?:its |the )?(?:new )?(${ROLE})(?:,? effective (${DATE}))?`,
      );
      if (m) {
        add("appointment", { subject, person: m[1]!, role: m[2]! }, sentence);
        if (m[3]) add("effective", { date: m[3] }, sentence);
        continue;
      }
      m = match(
        `(?:partnered with|formed a partnership with|entered into a partnership with) (${NAME})`,
      );
      if (m) {
        add("partnership", { subject, partner: m[1]! }, sentence);
        continue;
      }
      m = match(`announced a partnership with (?:the )?(${NAME})( to support [\\p{L} -]{5,100})?`);
      if (m) {
        add("partnership", { subject, partner: m[1]! }, sentence);
        if (m[2]) add("partnership_purpose", { purpose: m[2].trim() }, sentence);
        continue;
      }
      m = match(`launched (${NAME})`);
      if (m) {
        add("launch", { subject, product: m[1]! }, sentence);
        continue;
      }
      m = match(
        `announced the (?:launch|debut) of (?:the )?(${NAME})(?:, (inspired by [\\p{L} -]{5,100}))?`,
      );
      if (m) {
        add("announced_launch", { subject, product: m[1]! }, sentence);
        if (m[2]) add("launch_inspiration", { product: m[1]!, inspiration: m[2] }, sentence);
        continue;
      }
      m = match(`expanded (?:its )?operations into (${NAME})`);
      if (m && PLACES[m[1]!]) {
        add("expansion", { subject, place: m[1]! }, sentence);
        continue;
      }
      m = match("entered the (.+?) market");
      if (m && PLACES[m[1]!]) {
        add("entry", { subject, place: m[1]! }, sentence);
        continue;
      }
      m = match(`acquired (${NAME})`);
      if (m) {
        add("acquisition", { subject, target: m[1]! }, sentence);
        continue;
      }
      m = match(`hosted (${NAME})`);
      if (m) {
        add("event", { subject, event: m[1]! }, sentence);
        continue;
      }
      m = new RegExp(`^${escapeRe(subject)} will host (${NAME})\\.$`, "u").exec(sentence);
      if (m) {
        add("scheduled_event", { subject, event: m[1]! }, sentence);
        continue;
      }
      m = new RegExp(`^${escapeRe(subject)} has (\\d[\\d,]*) employees\\.$`, "u").exec(sentence);
      if (m) {
        add("employees", { subject, count: m[1]! }, sentence);
        continue;
      }
      m = new RegExp(
        `^${escapeRe(subject)} operates in (\\d[\\d,]*) (markets|countries)\\.$`,
        "u",
      ).exec(sentence);
      if (m) {
        add(m[2]! as "markets" | "countries", { subject, count: m[1]! }, sentence);
        continue;
      }
      // Native Spanish/Portuguese sources use the same closed fact grammar.
      m = new RegExp(
        `^${escapeRe(subject)} (?:(?:nombró|designó) a |(?:nomeou|designou) )(${NAME}) (?:como|para el cargo de|para o cargo de) (${ROLE})\\.$`,
        "u",
      ).exec(sentence);
      if (m) {
        add("appointment", { subject, person: m[1]!, role: m[2]! }, sentence);
        continue;
      }
      m = new RegExp(
        `^${escapeRe(subject)} (?:estableció una alianza con|firmou uma parceria com) (${NAME})\\.$`,
        "u",
      ).exec(sentence);
      if (m) {
        add("partnership", { subject, partner: m[1]! }, sentence);
        continue;
      }
      m = new RegExp(`^${escapeRe(subject)} (?:lanzó|lançou) (${NAME})\\.$`, "u").exec(sentence);
      if (m) {
        add("launch", { subject, product: m[1]! }, sentence);
        continue;
      }
      m = new RegExp(
        `^${escapeRe(subject)} (?:amplió sus operaciones a|expandiu suas operações para) (${NAME})\\.$`,
        "u",
      ).exec(sentence);
      const place = m?.[1] ? canonicalPlace(m[1]) : undefined;
      if (m && place) {
        add("expansion", { subject, place }, sentence);
        continue;
      }
      m = new RegExp(`^${escapeRe(subject)} (?:adquirió|adquiriu) (${NAME})\\.$`, "u").exec(
        sentence,
      );
      if (m) {
        add("acquisition", { subject, target: m[1]! }, sentence);
        continue;
      }
      m = new RegExp(
        `^${escapeRe(subject)} (?:cuenta con|tiene|conta com|tem) (\\d[\\d,]*) (?:empleados|funcionários)\\.$`,
        "u",
      ).exec(sentence);
      if (m) {
        add("employees", { subject, count: m[1]! }, sentence);
        continue;
      }
      m = new RegExp(
        `^${escapeRe(subject)} (?:opera en|opera em) (\\d[\\d,]*) (mercados|países)\\.$`,
        "u",
      ).exec(sentence);
      if (m)
        add(m[2] === "mercados" ? "markets" : "countries", { subject, count: m[1]! }, sentence);
    }
  }
  const events = facts.filter(
    (f) =>
      ![
        "employees",
        "markets",
        "countries",
        "effective",
        "launch_inspiration",
        "partnership_purpose",
        "recognized_products",
      ].includes(f.kind),
  );
  const details = extractDetails(input, facts);
  if (!events.length || facts.length + details.length < 2)
    throw new EditorialHold(
      "RSS_RULES_INSUFFICIENT: need a supported event and two distinct structured facts; editor review required",
    );
  const headlineKinds: Partial<Record<FactKind, RegExp>> = {
    recognition: /ConsumerLab Seal of Approval/i,
    appointment: /\b(?:appoint\w*|names?|named|nombr\w*|design\w*|nomeou)\b/i,
    partnership: /\b(?:partner\w*|alianza|parceria)\b/i,
    launch: /\b(?:launch\w*|lanza\w*|lanzó|lançou)\b/i,
    announced_launch: /\b(?:launch\w*|lanza\w*|lanzó|lançou)\b/i,
    expansion: /\b(?:expand\w*|expansion|amplía|amplió|expandiu)\b/i,
    entry: /\b(?:enters?|entered|entry)\b/i,
    acquisition: /\b(?:acquir\w*|acquisition|adquiere|adquirió|adquiriu)\b/i,
    event: /\b(?:host\w*|event|summit|convention|conference)\b/i,
    scheduled_event: /\b(?:host\w*|event|summit|convention|conference)\b/i,
  };
  const lead = events.find((fact) => {
    // subjects are verified trade/legal aliases for the same matched company.
    const subject = fact.slots.subject ?? "";
    const subjectMatches =
      norm(input.headline).includes(norm(subject)) ||
      (!!input.subjects?.includes(subject) &&
        input.subjects.some((alias) => norm(input.headline).includes(norm(alias))));
    const aliasMatch =
      fact.kind === "recognition" &&
      subjects.some(
        (alias) =>
          ` ${norm(subject)} `.includes(` ${norm(alias)} `) &&
          ` ${norm(input.headline)} `.includes(` ${norm(alias)} `),
      );
    if ((!subjectMatches && !aliasMatch) || !headlineKinds[fact.kind]?.test(input.headline))
      return false;
    const object =
      fact.slots.person ??
      fact.slots.partner ??
      fact.slots.product ??
      fact.slots.target ??
      fact.slots.event;
    if (fact.kind === "recognition")
      return !!fact.slots.award && norm(input.headline).includes(norm(fact.slots.award));
    if (object) return norm(input.headline).includes(norm(object));
    if (fact.slots.place)
      return [fact.slots.place, ...(PLACES[fact.slots.place] ?? [])].some((name) =>
        norm(input.headline).includes(norm(name)),
      );
    return false;
  });
  if (!lead)
    throw new EditorialHold(
      "RSS_RULES_EVENT_MISMATCH: no structured event matches the headline subject and object",
    );
  return {
    facts: [lead, ...facts.filter((f) => f !== lead), ...details].slice(0, 12),
    publication: input.publication,
    url: input.url,
    headline: input.headline,
    published: input.published,
  };
}

const lowerInitial = (s: string) =>
  /^(The |La |Las |El |O |A |As )/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s;
/** Same fact sheet in each language. No free-text translation or English fallback. */
export function renderNews(sheet: NewsFacts, language: Language): Draft {
  if (!sheet.facts?.length || !sheet.publication?.trim())
    throw new EditorialHold("RSS_RULES_NO_FACT_SHEET: missing structured facts or attribution");
  const seed = `${sheet.url}|${language}`;
  const slotsFor = (fact: StructuredFact, quotedRole: boolean) => {
    const slots = { ...fact.slots, publication: sheet.publication };
    if (slots.place && language !== "en") {
      const place = PLACES[slots.place];
      if (!place) throw new EditorialHold(`RSS_RULES_UNKNOWN_PLACE: ${slots.place}`);
      slots.place = place[language === "es" ? 0 : 1];
    }
    if (slots.count && language !== "en") {
      const numbers: Record<string, [string, string]> = {
        one: ["un", "um"],
        two: ["dos", "dois"],
        three: ["tres", "três"],
        four: ["cuatro", "quatro"],
        five: ["cinco", "cinco"],
        six: ["seis", "seis"],
        seven: ["siete", "sete"],
        eight: ["ocho", "oito"],
        nine: ["nueve", "nove"],
        ten: ["diez", "dez"],
      };
      slots.count = numbers[slots.count]?.[language === "es" ? 0 : 1] ?? slots.count;
    }
    if (slots.role && quotedRole) {
      const roles: Record<string, [string, string]> = {
        "Chief Scientific Officer": [
          "responsable de la dirección científica",
          "responsável pela direção científica",
        ],
        "Chief Commercial Officer": [
          "responsable de la dirección comercial",
          "responsável pela direção comercial",
        ],
      };
      const translated = roles[slots.role];
      if (language !== "en" && translated)
        slots.role = `${translated[language === "es" ? 0 : 1]} (${slots.role})`;
      else if (language !== "en") slots.role = `“${slots.role}”`;
    }
    // Short source wording is explicitly quoted, not passed off as a translated claim.
    if (slots.purpose) slots.purpose = `“${slots.purpose}”`;
    if (slots.inspiration) slots.inspiration = `“${slots.inspiration}”`;
    return Object.fromEntries(
      Object.entries(slots).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  };
  const clauses = sheet.facts.map((fact, index) => {
    const options = LEXICON[fact.kind][language]
      .map((template) => fill(template, slotsFor(fact, true)))
      .filter((clause) => !norm(fact.evidence).includes(norm(clause)));
    if (!options.length)
      throw new EditorialHold("RSS_RULES_ORIGINALITY: no distinct construction available");
    return options[variant(`${seed}|${fact.kind}|${index}`, options.length)]!;
  });
  // Never truncate a factual headline or copy the original headline.
  const titles = LEXICON[sheet.facts[0]!.kind][language]
    .map((template) => fill(template, slotsFor(sheet.facts[0]!, false)))
    .filter((title) => title.length <= 200 && norm(title) !== norm(sheet.headline));
  if (!titles.length)
    throw new EditorialHold("RSS_RULES_HEADLINE: no complete original headline fits");
  const title = titles[variant(`${seed}|title`, titles.length)]!;
  const attributed = clauses.map((clause, index) => {
    // Statements and context already identify the source; avoid stacked attribution.
    if (
      [
        "testing_statement",
        "quality_history_statement",
        "independent_evaluation",
        "internal_testing",
        "recognition_scope",
        "manufacturing_standards",
      ].includes(sheet.facts[index]!.kind)
    )
      return `${clause}.`;
    const options = ATTRIBUTION[language];
    return fill(options[(variant(seed, options.length) + index) % options.length]!, {
      source: sheet.publication,
      clause: lowerInitial(clause),
    });
  });
  // Group related context into a coherent paragraph instead of repeating the source
  // in a separate one-sentence paragraph for every data point.
  const body_paragraphs = [...attributed];
  const scopeIndex = sheet.facts.findIndex((f) => f.kind === "recognition_scope");
  const countIndex = sheet.facts.findIndex((f) => f.kind === "recognized_products");
  if (scopeIndex > 0 && countIndex > 0) {
    body_paragraphs[countIndex] = `${attributed[scopeIndex]} ${attributed[countIndex]}`;
    body_paragraphs[scopeIndex] = "";
  }
  const paragraphs = body_paragraphs.filter(Boolean);
  if (paragraphs.length >= 6) {
    const headings = {
      en: ["## Details of the announcement", "## Context and statements"],
      es: ["## Detalles del anuncio", "## Contexto y declaraciones"],
      pt: ["## Detalhes do anúncio", "## Contexto e declarações"],
    };
    paragraphs.splice(1, 0, headings[language][0]!);
    const statement = paragraphs.findIndex((p) => /Chief (Scientific|Commercial) Officer/.test(p));
    if (statement > 2) paragraphs.splice(statement, 0, headings[language][1]!);
  }
  return {
    title,
    dek: attributed[1] ?? attributed[0]!,
    body_paragraphs: paragraphs,
    seo_title: title,
    seo_description: body_paragraphs[0]!,
    open_questions: [],
  };
}
