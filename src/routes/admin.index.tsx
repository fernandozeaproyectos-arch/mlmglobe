import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/")({
  component: Overview,
});

function Overview() {
  const { adminAuth } = Route.useRouteContext();
  const role = adminAuth.status === "ok" ? adminAuth.profile.role : null;
  return (
    <section>
      <h1 className="text-2xl font-semibold">Overview</h1>
      <p className="mt-2 text-muted-foreground">Signed in with role: {role}. Choose a section from the menu.</p>
    </section>
  );
}
