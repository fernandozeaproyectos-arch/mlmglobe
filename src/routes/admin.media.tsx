import { createFileRoute } from "@tanstack/react-router";
import { SectionPlaceholder } from "@/components/admin/Section";
import { canAccess } from "@/lib/admin-access";

export const Route = createFileRoute("/admin/media")({
  // Guard runs before any loader or data request for this route.
  beforeLoad: ({ context }) => ({
    authorized: context.adminAuth.status === "ok" && canAccess(context.adminAuth.profile, "media"),
  }),
  component: () => <SectionPlaceholder section="media" authorized={Route.useRouteContext().authorized} />,
});
