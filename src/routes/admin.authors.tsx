import { createFileRoute } from "@tanstack/react-router";
import { Crud } from "@/components/admin/Crud";
import { Guard, History, roleIn } from "@/components/admin/access";

export const Route = createFileRoute("/admin/authors")({
  head: () => ({ meta: [{ title: "Authors — MLM Globe admin" }, { name: "robots", content: "noindex" }] }),
  component: () => (
    <Guard section="authors" title="Authors">
      {(role) => (
        <>
          <Crud table="authors" title="Author profiles" orderBy="display_name" ascending searchKey="display_name"
            canWrite={roleIn(role, ["admin", "editor"])} canDelete={roleIn(role, ["admin"])}
            defaults={{ active: true, is_public: false }}
            note={<>Only real people may be added. An author must be <strong>active</strong> to be chosen for a draft. Keep <strong>public</strong> off until the person has approved their name and biography. Minimum for drafting: display name, a unique slug and active on.</>}
            fields={[
              { key: "display_name", type: "text", required: true, list: true },
              { key: "slug", type: "text", required: true, list: true, help: "Lowercase letters, numbers and hyphens." },
              { key: "profile_id", label: "Linked back-office user", type: "fk", fk: { table: "profiles", label: "full_name" } },
              { key: "bio_en", label: "Biography (English)", type: "textarea" },
              { key: "bio_es", label: "Biografía (español)", type: "textarea" },
              { key: "credentials", type: "text" },
              { key: "public_links", type: "json" },
              { key: "active", type: "bool", list: true },
              { key: "is_public", label: "Public", type: "bool", list: true },
            ]} />
          <History table="authors" />
        </>
      )}
    </Guard>
  ),
});
