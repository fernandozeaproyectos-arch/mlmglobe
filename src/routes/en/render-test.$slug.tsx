import { createFileRoute, notFound } from "@tanstack/react-router";
import { getRenderTestBySlug } from "@/lib/render-test.functions";

// Server-rendered, data-dependent route. The loader runs on the server for the
// initial document request, so title/description/robots and the record content
// are present in the raw HTML without any client-side JavaScript.
export const Route = createFileRoute("/en/render-test/$slug")({
  loader: async ({ params }) => {
    const record = await getRenderTestBySlug({ data: { slug: params.slug } });
    if (!record) throw notFound();
    return { record };
  },
  head: ({ loaderData }) => {
    const record = loaderData?.record;
    return {
      meta: [
        { title: record ? `${record.title} — Render Test` : "Render Test" },
        { name: "description", content: record?.body ?? "Render test record" },
        { name: "robots", content: "noindex, nofollow" },
      ],
    };
  },
  component: RenderTestPage,
  notFoundComponent: () => <p>Record not found.</p>,
  errorComponent: () => <p>Record could not be loaded.</p>,
});

function RenderTestPage() {
  const { record } = Route.useLoaderData();

  return (
    <main>
      <h1>{record.title}</h1>
      <p>{record.body}</p>
    </main>
  );
}
