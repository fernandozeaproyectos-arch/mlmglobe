// Pure caption builder: only the article's own title, summary, topics and link. Nothing invented.
export const SITE = "https://mlmglobe.com";
const READ: Record<string, string> = { en: "Read the full story", es: "Lee la nota completa", pt: "Leia a matéria completa" };
const BASE_TAGS = ["MLMGlobe", "DirectSelling"];

export function tagOf(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 ]/g, " ")
    .split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join("");
}

export function buildCaption(a: { lang: string; title: string; dek: string | null; url: string; topics: string[] }) {
  if (!["en", "es", "pt"].includes(a.lang)) throw new Error("only en/es/pt");
  const seen = new Set<string>();
  const hashtags = [...BASE_TAGS, ...a.topics.map(tagOf).filter(Boolean)]
    .filter((h) => !seen.has(h.toLowerCase()) && seen.add(h.toLowerCase())).slice(0, 30);
  const body = [a.title.trim(), a.dek?.trim(), `${READ[a.lang]}: ${a.url.replace(/^https:\/\//, "")}`].filter(Boolean).join("\n\n");
  const caption = `${body}\n\n${hashtags.map((h) => `#${h}`).join(" ")}`.slice(0, 2200);
  return { caption, hashtags };
}
