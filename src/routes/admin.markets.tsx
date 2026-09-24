import { createFileRoute } from "@tanstack/react-router";
import { Constants } from "@/integrations/supabase/types";
import { Crud } from "@/components/admin/Crud";
import { Guard, History, roleIn } from "@/components/admin/access";

const E = Constants.public.Enums;
export const Route = createFileRoute("/admin/markets")({
  component: () => (
    <Guard section="markets" title="Markets">
      {(role) => (
        <>
          <Crud table="company_markets" title="Company markets (source required)" orderBy="entry_date" canWrite={roleIn(role, ["admin", "editor"])} canDelete={roleIn(role, ["admin", "editor"])}
            fields={[{ key: "company_id", type: "fk", fk: { table: "companies", label: "legal_name" }, required: true }, { key: "country_id", type: "fk", fk: { table: "countries", label: "name_en" }, required: true }, { key: "status", type: "enum", options: E.market_status, required: true }, { key: "entry_date", type: "date" }, { key: "exit_date", type: "date" }, { key: "operation_type", type: "text" }, { key: "source_id", type: "fk", fk: { table: "sources", label: "url" }, required: true }]} />
          <History table="company_markets" />
        </>
      )}
    </Guard>
  ),
});
