/**
 * Public article rendering. Used by the back-office preview and intended for the future public page.
 * It receives only public-safe fields: never pass readiness, risk, notes or response workflow data.
 */
export type PublicCitation = { publication_name: string; source_title: string | null; url: string; role: string; tier: string };
export type PublicArticleProps = {
  language: "en" | "es" | "pt" | "de" | "fr";
  title: string;
  dek: string | null;
  bodyHtml: string;
  nature: "editorial" | "partner";
  authorName: string | null;
  publishedAt: string | null;
  updatedAt: string | null;
  imageUrl?: string | null;
  imageAlt?: string | null;
  citations: PublicCitation[];
  corrections: { corrected_at: string; correction_text: string }[];
};

export function citationSentence(c: PublicCitation, lang: "en" | "es" | "pt" | "de" | "fr") {
  const t = c.source_title ? `“${c.source_title}”` : "";
  if (lang === "de") return `Laut ${c.publication_name}${t ? `, in ${t}` : ""}.`;
  if (lang === "fr") return `Selon ${c.publication_name}${t ? `, dans ${t}` : ""}.`;
  if (lang === "pt") return `Segundo ${c.publication_name}${t ? `, em ${t}` : ""}.`;
  return lang === "es"
    ? `Según ${c.publication_name}${t ? `, en ${t}` : ""}.`
    : `According to ${c.publication_name}${t ? `, in ${t}` : ""}.`;
}

export function ArticlePublicView(p: PublicArticleProps) {
  const es = p.language === "es";
  const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString(p.language) : null);
  return (
    <article lang={p.language}>
      {p.nature === "partner" && (
        <p className="mb-2 inline-block border px-2 py-0.5 text-sm font-semibold">
          {es ? "Contenido de socio" : p.language === "pt" ? "Conteúdo de parceiro" : "Partner content"}
        </p>
      )}
      <h1 className="text-3xl font-semibold">{p.title}</h1>
      {p.dek && <p className="mt-2 text-lg">{p.dek}</p>}
      <p className="mt-2 text-sm">
        {p.authorName ?? (p.language !== "en" ? "Autor" : "Author")}
        {fmt(p.publishedAt) && <> · {p.language !== "en" ? "Publicado" : "Published"} {fmt(p.publishedAt)}</>}
        {fmt(p.updatedAt) && <> · {es ? "Actualizado" : p.language === "pt" ? "Atualizado" : "Updated"} {fmt(p.updatedAt)}</>}
      </p>
      {p.imageUrl && <img src={p.imageUrl} alt={p.imageAlt ?? ""} className="mt-4 max-w-full" />}
      <div className="prose mt-4" dangerouslySetInnerHTML={{ __html: p.bodyHtml }} />
      {p.citations.length > 0 && (
        <section className="mt-6">
          <h2 className="font-semibold">{es ? "Fuentes" : p.language === "pt" ? "Fontes" : "Sources"}</h2>
          <ul className="list-disc pl-5">
            {p.citations.map((c) => (
              <li key={c.url + c.role}><a className="underline" href={c.url} rel="noopener">{citationSentence(c, p.language)}</a></li>
            ))}
          </ul>
        </section>
      )}
      {p.corrections.length > 0 && (
        <section className="mt-6">
          <h2 className="font-semibold">{es ? "Correcciones" : p.language === "pt" ? "Correções" : "Corrections"}</h2>
          <ul>{p.corrections.map((c) => <li key={c.corrected_at}><strong>{fmt(c.corrected_at)}:</strong> {c.correction_text}</li>)}</ul>
        </section>
      )}
    </article>
  );
}
