import { getRouteApi } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { canAccess, type Role, type SectionKey } from "@/lib/admin-access";
import { NotAuthorized, Loading, ErrorState, Empty } from "./states";

const adminApi = getRouteApi("/admin");

export function useAdmin() {
  const { adminAuth } = adminApi.useRouteContext();
  return adminAuth.status === "ok" ? adminAuth : null;
}
export const roleIn = (r: Role | null | undefined, list: Role[]) => !!r && list.includes(r);

/** Renders children only when the role may open the section; otherwise no protected request is made. */
export function Guard({ section, title, children }: { section: SectionKey; title: string; children: (role: Role, userId: string) => ReactNode }) {
  const a = useAdmin();
  const ok = !!a && canAccess(a.profile, section);
  return (
    <section aria-labelledby="page-title">
      <h1 id="page-title" className="mb-4 text-2xl font-semibold">{title}</h1>
      {ok ? children(a!.profile.role!, a!.userId) : <NotAuthorized />}
    </section>
  );
}

/** Read-only audit trail from editorial_activity_log (RLS decides who may read it). */
export function History({ table, limit = 30 }: { table: string; limit?: number }) {
  const q = useQuery({
    queryKey: ["history", table],
    queryFn: async () => {
      const { data, error } = await supabase.from("editorial_activity_log").select("id,occurred_at,actor_id,action,table_name").eq("table_name", table).order("occurred_at", { ascending: false }).limit(limit);
      if (error) throw error;
      return data;
    },
  });
  return (
    <details className="mb-6 rounded border p-3">
      <summary className="cursor-pointer font-semibold">History: {table} (read-only)</summary>
      {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? <Empty>No history visible to your role.</Empty> : (
        <ul className="mt-2 text-xs">{q.data.map((h) => <li key={h.id}>{new Date(h.occurred_at).toLocaleString()} · {h.action} · actor {h.actor_id?.slice(0, 8) ?? "system"}</li>)}</ul>
      )}
    </details>
  );
}
