// Pure caption builder: only the article's own title, summary, topics and link. Nothing invented.
export const SITE = "https://mlmglobe.com";
const READ: Record<string, string> = { en: "Read the full story", es: "Lee la nota completa", pt: "Leia a matéria completa" };
const BASE_TAGS = ["MLMGlobe", "DirectSelling"];
// Generic industry tags used only to reach exactly HASHTAG_COUNT when an article has too few topics.
const FILLER_TAGS = ["NetworkMarketing", "MLM", "BusinessNews", "Entrepreneurship", "DirectSellingNews"];
export const HASHTAG_COUNT = 5;

export function tagOf(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ]/g, " ")
    .split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join("");
}

/** Dedupes (case-insensitive) and returns exactly 5 tags: given tags first, then generic filler. */
export function exactHashtags(tags: string[]) {
  const seen = new Set<string>();
  return [...tags, ...FILLER_TAGS].filter((h) => h && !seen.has(h.toLowerCase()) && seen.add(h.toLowerCase())).slice(0, HASHTAG_COUNT);
}

export function buildCaption(a: { lang: string; title: string; dek: string | null; url: string; topics: string[] }) {
  if (!["en", "es", "pt"].includes(a.lang)) throw new Error("only en/es/pt");
  const hashtags = exactHashtags([...BASE_TAGS, ...a.topics.map(tagOf)]);
  const body = [a.title.trim(), a.dek?.trim(), `${READ[a.lang]}: ${a.url.replace(/^https:\/\//, "")}`].filter(Boolean).join("\n\n");
  const caption = `${body.slice(0, 2200 - 200)}\n\n${hashtags.map((h) => `#${h}`).join(" ")}`;
  return { caption, hashtags };
}

/** Rewrites an already-saved caption so its final hashtag line has exactly 5 tags. */
export function normalizeCaption(caption: string) {
  const m = /\n\n((?:#\w+\s*)+)$/.exec(caption.trimEnd());
  const existing = m ? m[1]!.match(/#\w+/g)!.map((t) => t.slice(1)) : [];
  const body = m ? caption.trimEnd().slice(0, m.index) : caption.trimEnd();
  return `${body}\n\n${exactHashtags([...BASE_TAGS, ...existing]).map((h) => `#${h}`).join(" ")}`;
}
