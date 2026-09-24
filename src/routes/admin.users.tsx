import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ALL_DESKS, ALL_ROLES, canAccess, type Desk, type Role } from "@/lib/admin-access";
import { Empty, ErrorState, Loading, NotAuthorized } from "@/components/admin/states";

export const Route = createFileRoute("/admin/users")({
  beforeLoad: ({ context }) => ({
    authorized: context.adminAuth.status === "ok" && canAccess(context.adminAuth.profile, "users"),
    selfId: context.adminAuth.status === "ok" ? context.adminAuth.userId : null,
  }),
  component: UsersPage,
});

function UsersPage() {
  const { authorized, selfId } = Route.useRouteContext();
  return (
    <section aria-labelledby="users-title">
      <h1 id="users-title" className="mb-4 text-2xl font-semibold">Users</h1>
      {authorized && selfId ? <UsersTable selfId={selfId} /> : <NotAuthorized />}
    </section>
  );
}

type DeskRow = { id: string; profile_id: string; desk: Desk; starts_at: string; ends_at: string | null; active: boolean };

function UsersTable({ selfId }: { selfId: string }) {
  const q = useQuery({
    queryKey: ["admin", "users"],
    queryFn: async () => {
      const [p, d] = await Promise.all([
        supabase.from("profiles").select("id, full_name, role, active, created_at").order("created_at"),
        supabase.from("profile_desks").select("id, profile_id, desk, starts_at, ends_at, active").order("starts_at"),
      ]);
      if (p.error) throw p.error;
      if (d.error) throw d.error;
      return { profiles: p.data, desks: d.data as DeskRow[] };
    },
  });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  if (!q.data || q.data.profiles.length === 0) return <Empty>No profiles yet.</Empty>;
  return (
    <ul className="space-y-4">
      {q.data.profiles.map((p) => (
        <UserCard key={p.id} profile={p} desks={q.data!.desks.filter((d) => d.profile_id === p.id)} isSelf={p.id === selfId} />
      ))}
    </ul>
  );
}

function UserCard({ profile, desks, isSelf }: {
  profile: { id: string; full_name: string | null; role: Role | null; active: boolean };
  desks: DeskRow[];
  isSelf: boolean;
}) {
  const qc = useQueryClient();
  const [err, setErr] = useState<unknown>(null);
  const [desk, setDesk] = useState<Desk>("direction");
  const [start, setStart] = useState(new Date().toISOString().slice(0, 10));
  const [end, setEnd] = useState("");

  const run = useMutation({
    mutationFn: async (fn: () => PromiseLike<{ error: unknown }>) => {
      const { error } = await fn();
      if (error) throw error;
    },
    onMutate: () => setErr(null),
    onError: (e) => setErr(e),
    onSettled: () => qc.invalidateQueries({ queryKey: ["admin", "users"] }),
  });
  const locked = isSelf || run.isPending;
  const label = profile.full_name || profile.id.slice(0, 8);

  return (
    <li className="rounded border p-4">
      <h2 className="font-semibold">{label} {isSelf && <span className="text-sm font-normal text-muted-foreground">(you — cannot edit your own access)</span>}</h2>
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={profile.active} disabled={locked}
            onChange={(e) => run.mutate(() => supabase.from("profiles").update({ active: e.target.checked }).eq("id", profile.id))} />
          Active
        </label>
        <label className="flex items-center gap-2">
          Role
          <select className="rounded border px-2 py-1" value={profile.role ?? ""} disabled={locked}
            onChange={(e) => run.mutate(() => supabase.from("profiles").update({ role: (e.target.value || null) as Role | null }).eq("id", profile.id))}>
            <option value="">No role</option>
            {ALL_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
      </div>

      <h3 className="mt-3 text-sm font-semibold">Desks</h3>
      {desks.length === 0 ? <p className="text-sm text-muted-foreground">No desks assigned.</p> : (
        <table className="mt-1 text-sm">
          <thead><tr><th className="pr-4 text-left">Desk</th><th className="pr-4 text-left">Start</th><th className="pr-4 text-left">End</th><th className="sr-only">Actions</th></tr></thead>
          <tbody>
            {desks.map((d) => (
              <tr key={d.id}>
                <td className="pr-4">{d.desk}</td>
                <td className="pr-4">{d.starts_at.slice(0, 10)}</td>
                <td className="pr-4">{d.ends_at ? d.ends_at.slice(0, 10) : "open"}</td>
                <td>
                  <button className="underline disabled:opacity-50" disabled={locked}
                    onClick={() => run.mutate(() => supabase.from("profile_desks").delete().eq("id", d.id))}>Remove</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!isSelf && (
        <form className="mt-2 flex flex-wrap items-end gap-2 text-sm" onSubmit={(e) => {
          e.preventDefault();
          run.mutate(() => supabase.from("profile_desks").insert({
            profile_id: profile.id, desk, starts_at: new Date(start).toISOString(), ends_at: end ? new Date(end).toISOString() : null,
          }));
        }}>
          <label>Desk<select className="ml-1 rounded border px-1 py-0.5" value={desk} onChange={(e) => setDesk(e.target.value as Desk)}>
            {ALL_DESKS.map((d) => <option key={d} value={d}>{d}</option>)}</select></label>
          <label>Start<input type="date" required className="ml-1 rounded border px-1" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label>End<input type="date" className="ml-1 rounded border px-1" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          <button type="submit" disabled={locked} className="rounded border px-2 py-0.5 disabled:opacity-50">Add desk</button>
        </form>
      )}
      {err != null && <div className="mt-2"><ErrorState error={err} /></div>}
    </li>
  );
}
