import { createFileRoute } from "@tanstack/react-router";
import { Crud } from "@/components/admin/Crud";
import { Guard, History, roleIn } from "@/components/admin/access";

export const Route = createFileRoute("/admin/topics")({
  component: () => (
    <Guard section="topics" title="Topics">
      {(role) => (
        <>
          <Crud table="topics" title="Topic taxonomy (closed list)" orderBy="name_en" searchKey="name_en" canWrite={roleIn(role, ["admin", "editor"])} canDelete={roleIn(role, ["admin"])}
            defaults={{ active: true, is_public: false }}
            note="Image order: custom article image, then this topic's fallback, then the site-wide fallback."
            fields={[
              { key: "name_en", type: "text", required: true }, { key: "name_es", type: "text", required: true }, { key: "slug_en", type: "text", required: true }, { key: "slug_es", type: "text", required: true },
              { key: "active", type: "bool" }, { key: "is_public", type: "bool" },
              { key: "fallback_image_id", label: "Topic fallback image", type: "fk", fk: { table: "media_assets", label: "storage_path" } },
            ]} />
          <History table="topics" />
        </>
      )}
    </Guard>
  ),
});
