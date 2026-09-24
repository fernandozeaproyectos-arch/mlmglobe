import { createFileRoute, Outlet } from "@tanstack/react-router";
import { NotAuthorized } from "@/components/admin/states";
import { canAccess } from "@/lib/admin-access";

export const Route = createFileRoute("/admin/articles")({
  // Guard runs before any child loader or data request.
  beforeLoad: ({ context }) => ({
    authorized: context.adminAuth.status === "ok" && canAccess(context.adminAuth.profile, "articles"),
  }),
  component: ArticlesLayout,
});

function ArticlesLayout() {
  const { authorized } = Route.useRouteContext();
  return authorized ? <Outlet /> : <NotAuthorized />;
}
