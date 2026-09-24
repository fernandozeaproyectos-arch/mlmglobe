import { createFileRoute } from "@tanstack/react-router";
import { ArticleEditor } from "@/components/articles/ArticleEditor";

export const Route = createFileRoute("/admin/articles/$id")({
  component: () => {
    const { adminAuth } = Route.useRouteContext();
    const { id } = Route.useParams();
    return adminAuth.status === "ok" ? <ArticleEditor key={id} id={id} profile={adminAuth.profile} /> : null;
  },
});
