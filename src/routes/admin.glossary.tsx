import { createFileRoute } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Constants } from "@/integrations/supabase/types";
import { Crud } from "@/components/admin/Crud";
import { Guard, History, roleIn } from "@/components/admin/access";
import { download } from "@/lib/csv";
import { must } from "@/lib/articles";

const E = Constants.public.Enums;
export const Route = createFileRoute("/admin/glossary")({
  component: () => (
    <Guard section="glossary" title="Glossary">
      {(role) => (
        <>
          <button type="button" className="mb-3 rounded border px-3 py-1 text-sm" onClick={async () => {
            const rows = await must(supabase.from("glossary_terms").select("term_language,term,slug,definition_html,counterpart_term_id,workflow_state").order("term"));
            download("glossary.json", JSON.stringify(rows, null, 2), "application/json");
          }}>Export glossary JSON (read-only, for translation)</button>
          <Crud table="glossary_terms" title="Terms" orderBy="term" searchKey="term" canWrite={roleIn(role, ["admin", "editor", "author", "reviewer"])} canDelete={roleIn(role, ["admin", "editor"])}
            readOnly={role === "translator"} defaults={{ is_public: false, translation_needed: false, workflow_state: "draft" }}
            note={role === "translator" ? "Read-only for translators." : "Controlled vocabulary; definitions are sanitized by the database."}
            fields={[
              { key: "term", type: "text", required: true }, { key: "term_language", type: "enum", options: E.article_language, required: true }, { key: "slug", type: "text", required: true },
              { key: "workflow_state", type: "enum", options: E.article_state }, { key: "is_public", type: "bool" }, { key: "translation_needed", type: "bool" },
              { key: "definition_html", type: "textarea", required: true, list: false },
              { key: "counterpart_term_id", type: "fk", fk: { table: "glossary_terms", label: "term" }, list: false },
              { key: "source_id", type: "fk", fk: { table: "sources", label: "url" }, list: false },
            ]} />
          <History table="glossary_terms" />
        </>
      )}
    </Guard>
  ),
});
