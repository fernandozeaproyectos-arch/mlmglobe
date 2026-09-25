import { createFileRoute, notFound, Outlet } from "@tanstack/react-router";
import { isLang, sectionFromSegment } from "@/lib/public/i18n";
import { NotFoundBody } from "@/components/site/NotFound";

/** Validates the localized section segment against the central route contract. */
export const Route = createFileRoute("/$lang/$section")({
  beforeLoad: ({ params }) => {
    if (!isLang(params.lang)) throw notFound();
    const section = sectionFromSegment(params.lang, params.section);
    if (!section) throw notFound();
    return { section };
  },
  component: () => <Outlet />,
  notFoundComponent: NotFoundBody,
});
