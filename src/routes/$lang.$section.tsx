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
  // Re-expose the shell's resolved site origin so leaf heads can build absolute URLs.
  loader: async ({ parentMatchPromise }) => {
    const m = (await parentMatchPromise) as { loaderData?: { origin?: string } };
    return { origin: m.loaderData?.origin ?? "" };
  },
  component: () => <Outlet />,
  notFoundComponent: NotFoundBody,
});
