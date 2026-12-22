import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { legacySectionPath } from "@/lib/imports/flask-links";
import { resolveArchiveArticle } from "@/lib/imports/flask-links.functions";
import { NotFoundBody } from "@/components/site/NotFound";

export const Route = createFileRoute("/$")({
  loader: async ({ params, location }) => {
    const legacy = params._splat ?? "";
    const section = legacySectionPath(legacy, location.searchStr);
    if (section) throw redirect({ href: section, statusCode: 301 });
    const news = legacy.match(/^news\/([a-z0-9-]+)-(\d+)$/);
    const numeric = legacy.match(/^noticia\/(\d+)$/);
    const id = Number(news?.[2] ?? numeric?.[1]);
    if (Number.isSafeInteger(id) && id > 0) {
      const target = await resolveArchiveArticle({ data: { id, originalSlug: news ? `${news[1]}-${news[2]}` : undefined } });
      if (target) throw redirect({ href: target, statusCode: 301 });
    }
    throw notFound();
  },
  head: () => ({ meta: [
    { title: "Archive address | MLM Globe" },
    { name: "description", content: "Archived MLM Globe addresses resolve only to available public coverage." },
    { property: "og:title", content: "Archive address | MLM Globe" },
    { property: "og:description", content: "Archived MLM Globe coverage." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  notFoundComponent: NotFoundBody,
});