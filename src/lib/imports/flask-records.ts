/** Imported archives never establish rights, verification, or language correctness by themselves. */
export function importedLanguageReady(language: string, title: string, body: string, englishTitle: string, englishBody: string) {
  if (!title.trim() || !body.trim() || body.trim() === "[]") return false;
  return language === "en" || (title.trim() !== englishTitle.trim() && body.trim() !== englishBody.trim());
}

export function importedSlug(title: string, id: number) {
  return `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "news"}-${id}`;
}

export function importedBody(raw: string) {
  const parsed: unknown = JSON.parse(raw || "[]");
  if (!Array.isArray(parsed) || !parsed.every((p) => typeof p === "string")) throw new Error("Invalid imported paragraphs");
  const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return parsed.filter((p) => p.trim()).map((p) => `<p>${escape(p)}</p>`).join("\n");
}