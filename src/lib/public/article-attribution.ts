/** Only attached public sources can contribute attribution; never infer sources from a subject or author. */
export function articleSourceNames(sources: { publication_name?: string | null }[]): string[] {
  const seen = new Set<string>();
  return sources.flatMap((source) => {
    const name = source.publication_name?.trim();
    if (!name || seen.has(name.toLocaleLowerCase())) return [];
    seen.add(name.toLocaleLowerCase());
    return [name];
  });
}