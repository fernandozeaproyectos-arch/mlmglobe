// Pure, deterministic evidence logic (no AI, no network, no Node APIs). Safe for server and browser.
// Extraction of full source pages, first-party related-document discovery, evidence readiness,
// the evidence package for future manual generation, and verification-question coverage.

export type ExtractionStatus = "ok" | "partial" | "robots_blocked" | "login_required" | "paywalled" | "anti_bot" | "network_error" | "unsupported_format" | "parse_failed" | "too_large" | "not_attempted";
export type EvidenceKind = "discovery_excerpt" | "full_source" | "related_document";
export type Authority = "primary" | "secondary" | "discovery_only";
export type Link = { url: string; text: string };
export type Extracted = {
  status: ExtractionStatus; error?: string; canonical: string; title: string | null; publisher: string | null;
  published: string | null; modified: string | null; text: string; headings: string[]; quotes: string[]; links: Link[];
};
export type EvidenceRecord = {
  evidence_kind: EvidenceKind; authority: Authority; url: string; canonical_url: string; title: string | null;
  extraction_status: ExtractionStatus; body_text: string | null; char_count?: number; content_format: string;
  published_at?: string | null; retrieved_at?: string; publisher?: string | null;
};

export const LIMITS = { MAX_RELATED: 3, MAX_BYTES: 6_000_000, MAX_TEXT: 300_000, MAX_PDF_PAGES: 150, TIMEOUT_MS: 20_000, COOLDOWN_HOURS: 6, PACKAGE_CHARS: 40_000, DEEP_PACKAGE_CHARS: 160_000 } as const;

/** Source types whose own pages/documents are first-party primary evidence. */
const PRIMARY_TYPES = new Set(["official_site", "newsroom", "regulator", "court", "financial_report", "securities_filing", "business_registry", "trademark_registry", "self_regulatory", "company_statement"]);
export const authorityFor = (kind: EvidenceKind, sourceType: string | null | undefined): Authority =>
  kind === "discovery_excerpt" ? "discovery_only" : sourceType && PRIMARY_TYPES.has(sourceType) ? "primary" : "secondary";
/** Watch kinds whose stories are forced to enhanced (sensitive) verification. */
export const SENSITIVE_KINDS = new Set(["regulator", "court_docket", "securities_filing", "self_regulatory_body"]);

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "\u2019", lsquo: "\u2018", ldquo: "\u201c", rdquo: "\u201d", mdash: "\u2014", ndash: "\u2013", hellip: "\u2026" };
export const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
  e[0] === "#" ? String.fromCodePoint(e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] ?? m);
const clean = (s: string) => decode(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const attr = (tagHtml: string, name: string) => tagHtml.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"))?.slice(2).find((x) => x !== undefined) ?? null;
const meta = (html: string, key: string) => {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const t = m[0]; const k = attr(t, "property") ?? attr(t, "name") ?? attr(t, "itemprop");
    if (k?.toLowerCase() === key.toLowerCase()) { const c = attr(t, "content"); if (c) return decode(c).trim(); }
  }
  return null;
};

/** Returns the full outer HTML of the element whose opening tag starts at `start` (balanced by tag name). */
export function outerAt(html: string, start: number) {
  const name = html.slice(start).match(/^<([a-z0-9]+)/i)?.[1]?.toLowerCase(); if (!name) return null;
  const re = new RegExp(`<(/?)${name}\\b[^>]*?(/?)>`, "gi"); re.lastIndex = start; let depth = 0; let m;
  while ((m = re.exec(html))) { if (m[2]) continue; depth += m[1] ? -1 : 1; if (depth === 0) return html.slice(start, re.lastIndex); }
  return null;
}
const firstMatch = (html: string, re: RegExp) => { const m = re.exec(html); return m ? outerAt(html, m.index) : null; };

const NOISE = /<(script|style|noscript|svg|nav|header|footer|aside|form|iframe|template|button|select)\b[\s\S]*?<\/\1>/gi;
const NOISE_CLASS = /(cookie|consent|banner|share|social|breadcrumb|newsletter|subscribe|advert|promo|related-media|site-footer|menu|skip-link|sidebar)/i;
function stripNoise(region: string) {
  let r = region.replace(/<!--[\s\S]*?-->/g, "").replace(NOISE, " ");
  // Drop elements whose class/id marks them as page furniture (menus, cookie notices, share bars, ads).
  for (let guard = 0; guard < 200; guard++) {
    const m = [...r.matchAll(/<(div|section|ul|p|span)\b[^>]*>/gi)].find((x) => NOISE_CLASS.test(`${attr(x[0], "class") ?? ""} ${attr(x[0], "id") ?? ""}`));
    if (!m || m.index === undefined) break; const o = outerAt(r, m.index); if (!o) break; r = r.slice(0, m.index) + " " + r.slice(m.index + o.length);
  }
  return r;
}
export function htmlToText(region: string) {
  return decode(region.replace(/<li\b[^>]*>/gi, "\n- ").replace(/<(br)\b[^>]*>/gi, "\n").replace(/<\/(p|div|h[1-6]|li|ul|ol|blockquote|section|article|tr|table)>/gi, "\n").replace(/<[^>]+>/g, " "))
    .replace(/[ \t\u00a0]+/g, " ").split("\n").map((l) => l.trim()).filter((l, i, a) => l && !(l === "-" ) && !(l === a[i - 1])).join("\n").trim();
}
export function extractQuotes(text: string) {
  const out: string[] = [];
  for (const m of text.matchAll(/[\u201c"]([^\u201c\u201d"]{25,600})[\u201d"]([^.\n]{0,160}\b(said|says|stated|according to|dijo|afirmó|señaló)\b[^.\n]{0,160})?/g)) out.push(m[0].trim());
  return [...new Set(out)].slice(0, 30);
}
const BLOCK_MARKERS: [ExtractionStatus, RegExp][] = [
  ["anti_bot", /resembles an abusive automated request|cf-challenge|captcha|are you a robot|access denied|attention required/i],
  ["paywalled", /subscribe to (continue|read)|paywall|subscriber[- ]only|premium content/i],
];

/** Deterministic main-content extraction for a fetched HTML page. */
export function extractHtml(html: string, fetchedUrl: string): Extracted {
  const canonicalTag = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => /rel\s*=\s*["']?canonical/i.test(t));
  let canonical = fetchedUrl;
  try { const c = canonicalTag ? attr(canonicalTag, "href") : meta(html, "og:url"); if (c) canonical = new URL(decode(c), fetchedUrl).toString(); } catch { /* keep fetched */ }
  // CANONICAL_URL_NOT_ARTICLE: a canonical pointing to the homepage (or dropping the article path) never replaces the article URL.
  if (lostArticlePath(fetchedUrl, canonical)) canonical = fetchedUrl;
  const path = (() => { try { return new URL(canonical).pathname; } catch { return ""; } })();
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
  const title = meta(html, "og:title") ?? (h1 ? clean(h1) : null) ?? (titleTag ? clean(titleTag) : null);
  const pd = pickPublished(html, canonical, Date.now(), fetchedUrl);
  const published = pd.date;
  const modified = meta(html, "article:modified_time") ?? meta(html, "dateModified") ?? null;
  const publisher = meta(html, "og:site_name") ?? null;
  const base = { canonical, title, publisher, published, modified, headings: [] as string[], quotes: [] as string[], links: [] as Link[], text: "" };

  // Region: the <article> describing this very page (Drupal "about"), its body field, articleBody, first <article>, <main>, <body>.
  let region: string | null = null;
  // Several <article about=path> blocks may exist (teaser header + full node): keep the longest body field.
  for (const m of html.matchAll(/<article\b[^>]*>/gi)) {
    if (path && attr(m[0], "about") === path && m.index !== undefined) {
      const art = outerAt(html, m.index);
      const bodyField = art ? firstMatch(art, /<div\b[^>]*class="[^"]*field--name-body[^"]*"[^>]*>/i) : null;
      if (bodyField && bodyField.length > (region?.length ?? 0)) region = bodyField;
    }
  }
  region ??= firstMatch(html, /<[a-z]+\b[^>]*itemprop="articleBody"[^>]*>/i) ?? firstMatch(html, /<article\b[^>]*>/i) ?? firstMatch(html, /<main\b[^>]*>/i) ?? html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
  const body = stripNoise(region);
  const text = htmlToText(body).slice(0, LIMITS.MAX_TEXT);
  const headings = [...body.matchAll(/<h([2-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => clean(m[2]!)).filter(Boolean);
  const links: Link[] = [];
  for (const m of body.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = attr(m[0].slice(0, m[0].indexOf(">") + 1), "href"); if (!href || href.startsWith("#") || /^(mailto|tel|javascript):/i.test(href)) continue;
    try { const u = new URL(decode(href), canonical); u.hash = ""; if (/^https?:$/.test(u.protocol)) links.push({ url: u.toString(), text: clean(m[1]!) }); } catch { /* skip */ }
  }
  const uniqLinks = links.filter((l, i) => links.findIndex((x) => x.url === l.url) === i);
  for (const [status, re] of BLOCK_MARKERS) if (re.test(html.slice(0, 20000)) && text.length < 1500) return { ...base, status, error: `Page looks blocked (${status.replace("_", " ")}).` };
  if (/<input\b[^>]*type=["']?password/i.test(html) && text.length < 800) return { ...base, status: "login_required", error: "The page asks for a login." };
  if (text.length < 200) return { ...base, text, headings, links: uniqLinks, status: "parse_failed", error: "No usable main text found on the page." };
  return { ...base, text, headings, quotes: extractQuotes(text), links: uniqLinks, status: text.length < 800 ? "partial" : "ok" };
}

/** Registrable-ish base domain: last two labels (three for common second-level public suffixes). */
export function baseDomain(host: string) {
  const h = host.toLowerCase().replace(/^www\./, ""); const p = h.split(".");
  const n = /^(co|com|gov|gob|org|net|ac|edu)$/.test(p[p.length - 2] ?? "") && (p[p.length - 1]?.length ?? 0) === 2 ? 3 : 2;
  return p.slice(-n).join(".");
}
const DOC_PATH = /\.pdf($|\?)|\/(cases?-proceedings|case|cases|docket|filings?|complaints?|orders?|judg(e)?ments?|decisions?|enforcement-actions?|litigation)\/[^/]+/i;
const DOC_TEXT = /\b(complaint|order|judg(e)?ment|decision|ruling|filing|case|docket|settlement|consent|demanda|resoluci[oó]n|sentencia|expediente)\b/i;
const INDEX_PATH = /\/(browse|search|list|index|all)\/?$/i;

/**
 * Directly linked first-party documents about the same story: same authoritative domain (or an explicitly
 * recognised official domain), document-like path or anchor text, no index pages, depth 1, conservative limit.
 */
export function relatedDocuments(links: Link[], primaryUrl: string, officialDomains: string[] = [], limit: number = LIMITS.MAX_RELATED) {
  let primary: URL; try { primary = new URL(primaryUrl); } catch { return []; }
  const allowed = new Set([baseDomain(primary.hostname), ...officialDomains.map(baseDomain)]);
  const self = primary.toString().replace(/\/$/, "");
  const picked = links.filter((l) => {
    let u: URL; try { u = new URL(l.url); } catch { return false; }
    if (!/^https?:$/.test(u.protocol) || !allowed.has(baseDomain(u.hostname))) return false;
    if (u.toString().replace(/\/$/, "") === self || INDEX_PATH.test(u.pathname) || u.pathname.split("/").filter(Boolean).length < 2 && !/\.pdf$/i.test(u.pathname)) return false;
    return DOC_PATH.test(u.pathname) || (DOC_TEXT.test(l.text) && /\.(pdf|html?)$|\/[^/.]+$/i.test(u.pathname) && /(legal|case|court|docket|filing|document|files)/i.test(u.pathname));
  });
  // Case/detail pages first, then documents, preserving page order within each group.
  const isPdf = (x: Link) => /\.pdf($|\?)/i.test(x.url);
  return [...picked.filter((x) => !isPdf(x)), ...picked.filter(isPdf)].slice(0, limit);
}

/** Minimal robots.txt check for our user agent (falls back to "*" group). Unparseable files allow. */
export function robotsAllows(robots: string | null, path: string, ua = "mlmglobeeditorialbot") {
  if (!robots || !/user-agent\s*:/i.test(robots)) return true;
  const groups: { agents: string[]; rules: [boolean, string][] }[] = []; let cur: (typeof groups)[number] | null = null; let lastWasAgent = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim(); const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i); if (!m) continue;
    const k = m[1]!.toLowerCase(); const v = m[2]!.trim();
    if (k === "user-agent") { if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); lastWasAgent = true; continue; }
    lastWasAgent = false; if (!cur) continue;
    if (k === "disallow" && v) cur.rules.push([false, v]); if (k === "allow" && v) cur.rules.push([true, v]);
  }
  const g = groups.find((x) => x.agents.some((a) => a !== "*" && ua.includes(a))) ?? groups.find((x) => x.agents.includes("*"));
  if (!g) return true;
  const match = (rule: string) => { const re = new RegExp(`^${rule.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")}`); return re.test(path); };
  const hits = g.rules.filter(([, r]) => match(r)).sort((a, b) => b[1].length - a[1].length);
  return hits.length ? hits[0]![0] : true;
}

export type Readiness = {
  level: "insufficient" | "brief" | "standard" | "deep"; primaryChars: number; excerptChars: number; supportingDocs: number;
  records: number; substantiveFacts: number; fullSourceStatus: ExtractionStatus | "missing"; warnings: string[]; generateAllowed: boolean;
};
const usable = (r: EvidenceRecord) => (r.extraction_status === "ok" || r.extraction_status === "partial") && !!r.body_text;
/** Sentences carrying a figure, date, percentage, amount or quoted statement — a deterministic proxy for substantive facts. */
export const isSubstantiveFact = (s: string) => s.length > 40 && /(\$\s?\d[\d,.]*|\d+(\.\d+)?\s?%|\b(19|20)\d{2}\b|\b\d{1,3}(,\d{3})+\b|[\u201c"][^\u201d"]{15,}[\u201d"])/.test(s);
export const substantiveFacts = (text: string) => text.split(/(?<=[.!?])\s+|\n/).filter(isSubstantiveFact).length;

/** Deterministic evidence-readiness classification before any manual AI generation. Never a word-count target. */
export function evidenceReadiness(records: EvidenceRecord[], sensitive: boolean): Readiness {
  const full = records.find((r) => r.evidence_kind === "full_source");
  const primaryFull = records.filter((r) => usable(r) && r.evidence_kind === "full_source");
  const docs = records.filter((r) => usable(r) && r.evidence_kind === "related_document" && r.authority === "primary");
  const excerptChars = records.filter((r) => r.evidence_kind === "discovery_excerpt").reduce((n, r) => n + (r.body_text?.length ?? 0), 0);
  const primaryChars = primaryFull.reduce((n, r) => n + (r.body_text?.length ?? 0), 0);
  const facts = [...primaryFull, ...docs].reduce((n, r) => n + substantiveFacts(r.body_text ?? ""), 0);
  const warnings: string[] = [];
  let level: Readiness["level"] = "insufficient";
  if (primaryChars >= 400 || excerptChars >= 80) level = "brief";
  if (primaryChars >= 1500 && facts >= 3) level = "standard";
  if (level === "standard" && docs.some((d) => (d.body_text?.length ?? 0) >= 5000) && (sensitive || facts >= 10)) level = "deep";
  const onlyExcerpt = primaryChars === 0;
  if (!full) warnings.push("Full-source retrieval has not been run for this detection.");
  else if (!usable(full)) warnings.push(`Full-source retrieval failed (${full.extraction_status.replace(/_/g, " ")}); only the discovery excerpt is available.`);
  if (sensitive && onlyExcerpt) warnings.push("Sensitive regulatory story with only a short discovery excerpt: retrieve the full official source before generating.");
  if (level === "brief" && !onlyExcerpt) warnings.push("Evidence supports a brief only. Do not pad; a short article is acceptable.");
  if (level === "insufficient") warnings.push("Not enough saved evidence to write a grounded draft.");
  return { level, primaryChars, excerptChars, supportingDocs: docs.length, records: records.length, substantiveFacts: facts, fullSourceStatus: full?.extraction_status ?? "missing", warnings, generateAllowed: level !== "insufficient" && !(sensitive && onlyExcerpt) };
}

/** Labelled, traceable evidence text for a manual generation. Primary first; discovery excerpt only as fallback context.
 *  The budget is shared fairly: full sources first, then related documents shortest-first with an equal share each,
 *  so one long document (e.g. an 80-page complaint) can never crowd out another official document. */
export function evidencePackage(records: EvidenceRecord[], max: number = LIMITS.PACKAGE_CHARS) {
  const rank = (r: EvidenceRecord) => (r.evidence_kind === "full_source" ? 0 : r.evidence_kind === "related_document" ? 1 : 2);
  const rows = records.filter(usable).sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? (a.body_text?.length ?? 0) - (b.body_text?.length ?? 0) : 0));
  const hasFull = rows.some((r) => r.evidence_kind !== "discovery_excerpt");
  const picked = rows.filter((r) => !(hasFull && r.evidence_kind === "discovery_excerpt"));
  let out = ""; const used: string[] = [];
  picked.forEach((r, i) => {
    const head = `\n[EVIDENCE ${used.length + 1} | ${r.evidence_kind} | ${r.authority} | ${r.title ?? ""} | ${r.canonical_url}${r.published_at ? ` | published ${r.published_at}` : ""}]\n`;
    const left = max - out.length - head.length; if (left < 200) return;
    const share = rank(r) === 1 ? Math.floor(left / picked.slice(i).filter((x) => rank(x) === 1).length) : left;
    out += head + (r.body_text ?? "").slice(0, share); used.push(r.canonical_url);
  });
  return { text: out.trim(), used };
}

// ---------- Verification-question coverage (deterministic keyword topics; never edits the draft) ----------
export type Coverage = { question: string; topic: string; status: "evidence_found" | "partial" | "not_in_evidence" | "needs_company_response" | "not_a_question"; note: string; snippets: { url: string; text: string }[] };
const TOPICS: { topic: string; q: RegExp; e: RegExp[]; partialNote?: string; needsResponse?: boolean }[] = [
  { topic: "responses", q: /\b(respons|comment|statement)/i, e: [], needsResponse: true },
  { topic: "payment_made", q: /\b(paid|collected)\b/i, e: [/\bwill pay \$[^.]{0,200}/i, /\bordered to pay\b[^.]{0,250}/i, /\bjudgment\b[^.]{0,120}\bis entered\b[^.]{0,200}/i],
    partialNote: "Evidence states the payment obligation and terms; it does not confirm that any money has been paid." },
  { topic: "allocation_distribution", q: /\b(allocat|distribut|split|among)\b/i, e: [/\bredress\b[^.]{0,250}/i, /\bjointly and severally\b[^.]{0,200}/i, /\bnearly all of which\b[^.]{0,200}/i] },
  { topic: "procedural_status", q: /\b(approved|entered|final|court|status)\b/i, e: [/\bproposed (final )?order\b[^.]{0,200}/i, /\bforce of law when approved and signed\b[^.]{0,120}/i, /\bfiled the complaint\b[^.]{0,200}/i, /\bDocument [\d-]+ Filed \d{2}\/\d{2}\/\d{2}/],
    partialNote: "Evidence shows the complaint and proposed order were filed and that the order takes effect only when a judge signs it; it does not show the court has entered it." },
  { topic: "order_requirements", q: /\b(requirements?|requires?|provisions?|terms)\b/i, e: [/\bproposed order requires\b[^.]{0,300}/i, /\bwill be required to\b[^.]{0,200}/i, /\bmust (terminate|require)\b[^.]{0,200}/i] },
  { topic: "conduct_allegations", q: /\b(conduct|alleg|practices|why)\b/i, e: [/\bcomplaint (also )?alleges?\b[^.]{0,300}/i, /\ballege that\b[^.]{0,300}/i, /\bFalsely telling\b[^.]{0,200}/i] },
  { topic: "entity_identity", q: /\b(identif|compan(y|ies)|entities|affiliates?|name)\b/i, e: [/\bWorld Wide Group[^.]{0,200}/i, /\bLeadership Team Development[^.]{0,200}/i, /\bAmway Corp\.?[^.]{0,200}/i] },
];
const COURT_ENTERED = /\b(IT IS SO ORDERED|SO ORDERED)\b[\s\S]{0,200}?\b(Dated|DATED|Entered|ENTERED)[^\n]{0,20}\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}/;

export function verificationCoverage(questions: string[], records: EvidenceRecord[]): Coverage[] {
  const ev = records.filter(usable).filter((r) => r.evidence_kind !== "discovery_excerpt");
  return questions.map((question) => {
    if (/^(Removed from body|Headline\/dek contain)/i.test(question)) return { question, topic: "grounding_note", status: "not_a_question", note: "Automatic grounding note, not a factual question.", snippets: [] };
    const t = TOPICS.find((x) => x.q.test(question));
    if (!t) return { question, topic: "unclassified", status: "not_in_evidence", note: "No deterministic topic rule matched; needs editor judgement.", snippets: [] };
    if (t.needsResponse) return { question, topic: t.topic, status: "needs_company_response", note: "Only the company can answer this; record a response request.", snippets: [] };
    const snippets: Coverage["snippets"] = [];
    for (const r of ev) { let per = 0; const flat = (r.body_text ?? "").replace(/\s+/g, " "); for (const re of t.e) { const m = flat.match(re); if (m && per < 2 && snippets.length < 4 && !snippets.some((s) => s.text === m[0].trim().slice(0, 300))) { snippets.push({ url: r.canonical_url, text: m[0].trim().slice(0, 300) }); per++; } } }
    if (!snippets.length) return { question, topic: t.topic, status: "not_in_evidence", note: "Not found in the stored evidence.", snippets };
    if (t.topic === "procedural_status" && ev.some((r) => COURT_ENTERED.test(r.body_text ?? ""))) return { question, topic: t.topic, status: "evidence_found", note: "A dated court entry appears in the stored documents.", snippets };
    return { question, topic: t.topic, status: t.partialNote ? "partial" : "evidence_found", note: t.partialNote ?? "Supporting passages found in official evidence.", snippets };
  });
}
/** Reads the "To verify before publication" list items from a draft body without changing it. */
export function verifyItems(bodyHtml: string) {
  const m = bodyHtml.match(/<h2>(To verify before publication|Pendiente de verificar|A verificar antes da publicação)<\/h2>\s*<ul>([\s\S]*?)<\/ul>/);
  return m ? [...m[2]!.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((x) => clean(x[1]!)) : [];
}

export type DateSource = "json_ld" | "open_graph" | "html_time" | "visible_text" | "canonical_url";
const MONTHS = ["january","february","march","april","may","june","july","august","september","october","november","december"];
const isoDay = (y: number, m: number, d: number) => { const dt = new Date(Date.UTC(y, m - 1, d)); return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt.toISOString() : null; };
/** Date from an article URL path `/YYYY/MM/DD/`; invalid or future dates are rejected. */
export function urlDate(url: string | null | undefined, now = Date.now()): string | null {
  if (!url) return null;
  let p = ""; try { p = new URL(url).pathname; } catch { return null; }
  const m = p.match(/\/(20\d{2})\/(\d{2})\/(\d{2})\//);
  const d = m ? isoDay(+m[1]!, +m[2]!, +m[3]!) : null;
  return d && Date.parse(d) <= now + 86400_000 ? d : null;
}
/** Ordered date search: JSON-LD, article:published_time, <time datetime>, visible text, canonical URL. Conflicts >1 day are flagged, never resolved silently. */
export function pickPublished(html: string, canonical: string, now = Date.now(), fetchedUrl = canonical): { date: string | null; source: DateSource | null; conflict: boolean } {
  const ok = (s: string | null | undefined) => { if (!s) return null; const t = Date.parse(s); return Number.isFinite(t) && t <= now + 86400_000 ? new Date(t).toISOString() : null; };
  const vm = html.replace(/<[^>]+>/g, " ").match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(20\d{2})\b/i);
  const vis = vm ? isoDay(+vm[3]!, MONTHS.indexOf(vm[1]!.toLowerCase()) + 1, +vm[2]!) : null;
  const found: [DateSource, string | null][] = [
    ["json_ld", ok(html.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1])],
    ["open_graph", ok(meta(html, "article:published_time"))],
    ["html_time", ok(html.match(/<time\b[^>]*datetime=["']([^"']+)["']/i)?.[1])],
    ["visible_text", ok(vis)],
    ["canonical_url", urlDate(canonical, now) ?? urlDate(fetchedUrl, now)],
  ];
  const hits = found.filter((f): f is [DateSource, string] => !!f[1]);
  if (!hits.length) return { date: null, source: null, conflict: false };
  const trusted = hits.filter(([s]) => s !== "visible_text");
  const conflict = trusted.some(([, d]) => Math.abs(Date.parse(d) - Date.parse(trusted[0]![1])) > 1.5 * 86400_000);
  return { date: hits[0]![1], source: hits[0]![0], conflict };
}

/** True when `final` lost the article path of `article` (homepage or a shorter path), e.g. a redirect or canonical to the site root. */
export function lostArticlePath(article: string | null | undefined, final: string | null | undefined) {
  try {
    const a = new URL(article ?? ""), f = new URL(final ?? "");
    const ap = a.pathname.replace(/\/+$/, ""), fp = f.pathname.replace(/\/+$/, "");
    return ap.length > 1 && (fp.length <= 1 || !ap.startsWith(fp) && !fp.startsWith(ap) && !fp.includes(ap.split("/").pop() ?? "\u0000")) ;
  } catch { return false; }
}
/** Same host with/without "www." (the site's own public address, used once when a bare-domain redirect lands on the homepage). */
export function wwwVariant(url: string) { const u = new URL(url); u.hostname = u.hostname.startsWith("www.") ? u.hostname.slice(4) : `www.${u.hostname}`; return u.toString(); }
/** The page H1/title must reasonably match the candidate headline before its body is accepted. */
export function titleMatches(pageTitle: string | null | undefined, headline: string) {
  const t = (x: string) => new Set(x.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").split(" ").filter((w) => w.length > 2));
  const a = t(pageTitle ?? ""), b = t(headline); if (!a.size || !b.size) return false;
  let n = 0; for (const w of b) if (a.has(w)) n++;
  return n / b.size >= 0.6;
}
