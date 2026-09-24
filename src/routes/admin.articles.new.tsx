import { createFileRoute } from "@tanstack/react-router";
import { ArticleEditor } from "@/components/articles/ArticleEditor";

export const Route = createFileRoute("/admin/articles/new")({
  component: () => {
    const { adminAuth } = Route.useRouteContext();
    return adminAuth.status === "ok" ? <ArticleEditor id={null} profile={adminAuth.profile} /> : null;
  },
});
