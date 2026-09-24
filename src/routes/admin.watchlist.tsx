import { createFileRoute } from "@tanstack/react-router";
import { SectionPlaceholder } from "@/components/admin/Section";
import { canAccess } from "@/lib/admin-access";

export const Route = createFileRoute("/admin/watchlist")({
  // Guard runs before any loader or data request for this route.
  beforeLoad: ({ context }) => ({
    authorized: context.adminAuth.status === "ok" && canAccess(context.adminAuth.profile, "watchlist"),
  }),
  component: () => <SectionPlaceholder section="watchlist" authorized={Route.useRouteContext().authorized} />,
});
