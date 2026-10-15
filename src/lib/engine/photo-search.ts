/** Keep provider search results tied to the actual subject, not generic visual modifiers. */
export function photoMatchesQuery(metadata: string, query: string): boolean {
  if (/\b(?:headquarters|hq)\b/i.test(metadata)) return false;
  const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const ignored = new Set(["modern", "generic", "empty", "interior", "close", "up", "view", "front", "photograph", "photo"]);
  const words = [...new Set(normalize(query).match(/[a-z]+/g) ?? [])].filter(w => !ignored.has(w));
  if (!words.length) return false;
  const text = normalize(metadata);
  return words.filter(w => new RegExp(`\\b${w}(?:s)?\\b`).test(text)).length >= Math.ceil(words.length / 2);
}

/** Three Openverse attempts cover specific, intermediate and generic subjects, not three near-identical city views. */
export function openverseQueries(queries: string[]): string[] {
  const unique = [...new Set(queries)];
  if (unique.length <= 3) return unique;
  return [unique[0], unique[Math.floor(unique.length / 2)], unique[unique.length - 1]].filter((q): q is string => typeof q === "string");
}