import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Empty, ErrorState, Loading } from "./states";
import { dbMessage } from "@/lib/articles";

export type Field = {
  key: string; label?: string;
  type: "text" | "textarea" | "number" | "bool" | "date" | "datetime" | "enum" | "fk" | "json" | "array";
  options?: readonly string[];
  fk?: { table: string; label: string; value?: string };
  required?: boolean; readOnly?: boolean; list?: boolean; help?: string;
};
export type CrudProps = {
  table: string; title: string; fields: Field[]; pk?: string[]; orderBy?: string; ascending?: boolean;
  canWrite: boolean; canDelete?: boolean; insertOnly?: boolean; readOnly?: boolean;
  defaults?: Record<string, unknown>; searchKey?: string; filter?: Record<string, unknown>;
  rowActions?: (row: Row) => ReactNode; note?: ReactNode;
};
type Row = Record<string, unknown>;
const AUDIT = ["created_at", "updated_at", "created_by", "updated_by"];
// Untyped access: the table name is dynamic. RLS still governs every request.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const from = (t: string): any => (supabase.from as unknown as (t: string) => unknown)(t);

function useFk(f: Field) {
  return useQuery({
    queryKey: ["fk", f.fk?.table, f.fk?.label], enabled: !!f.fk,
    queryFn: async () => {
      const v = f.fk!.value ?? "id";
      let query = from(f.fk!.table).select(`${v},${f.fk!.label}`);
      if (f.fk!.table === "companies") query = query.is("canonical_company_id", null);
      const { data, error } = await query.order(f.fk!.label as "id").limit(1000);
      if (error) throw error;
      return (data as unknown as Row[]).map((r) => ({ value: String(r[v]), label: String(r[f.fk!.label] ?? r[v]) }));
    },
  });
}

function FkLabel({ f, v }: { f: Field; v: unknown }) {
  const q = useFk(f);
  return <>{q.data?.find((o) => o.value === v)?.label ?? (v ? String(v).slice(0, 8) : "")}</>;
}

function Input({ f, value, onChange }: { f: Field; value: unknown; onChange: (v: unknown) => void }) {
  const fk = useFk(f);
  const id = `f-${f.key}`;
  const lab = <span>{f.label ?? f.key}{f.required && " *"}</span>;
  const cls = "block w-full rounded border px-2 py-1";
  let el: ReactNode;
  const s = value === null || value === undefined ? "" : String(value);
  switch (f.type) {
    case "textarea": el = <textarea id={id} className={cls} rows={3} value={s} onChange={(e) => onChange(e.target.value || null)} />; break;
    case "number": el = <input id={id} type="number" step="any" className={cls} value={s} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />; break;
    case "bool": el = <input id={id} type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />; break;
    case "date": el = <input id={id} type="date" className={cls} value={s.slice(0, 10)} onChange={(e) => onChange(e.target.value || null)} />; break;
    case "datetime": el = <input id={id} type="datetime-local" className={cls} value={s.slice(0, 16)} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)} />; break;
    case "enum": el = (
      <select id={id} className={cls} value={s} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">—</option>{f.options?.map((o) => <option key={o}>{o}</option>)}
      </select>); break;
    case "fk": el = (
      <select id={id} className={cls} value={s} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">—</option>{fk.data?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>); break;
    case "json": el = <textarea id={id} className={`${cls} font-mono text-xs`} rows={3} value={typeof value === "string" ? value : JSON.stringify(value ?? {}, null, 1)} onChange={(e) => { try { onChange(JSON.parse(e.target.value)); } catch { onChange(e.target.value); } }} />; break;
    case "array": el = <input id={id} className={cls} value={Array.isArray(value) ? value.join(",") : s} onChange={(e) => onChange(e.target.value.split(",").map((x) => x.trim()).filter(Boolean))} />; break;
    default: el = <input id={id} className={cls} value={s} onChange={(e) => onChange(e.target.value || null)} />;
  }
  return <label htmlFor={id} className="block text-sm">{lab}{el}{f.help && <span className="text-xs text-muted-foreground">{f.help}</span>}</label>;
}

export function Crud(p: CrudProps) {
  const qc = useQueryClient();
  const pk = p.pk ?? ["id"];
  const [search, setSearch] = useState("");
  const [edit, setEdit] = useState<Row | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = ["crud", p.table, p.filter, search];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      let s = from(p.table).select("*").limit(500);
      if (p.orderBy) s = s.order(p.orderBy as "id", { ascending: p.ascending ?? true });
      for (const [k, v] of Object.entries(p.filter ?? {})) s = v === null ? s.is(k, null) : s.eq(k as "id", v as string);
      if (search && p.searchKey) s = s.ilike(p.searchKey as "id", `%${search.replace(/[%,()]/g, "")}%`);
      const { data, error } = await s;
      if (error) throw error;
      return data as unknown as Row[];
    },
  });
  const match = (r: Row) => pk.reduce((acc, k) => acc.eq(k as "id", r[k] as string), from(p.table));
  async function save() {
    if (!edit) return;
    setBusy(true); setErr(null);
    const payload: Row = {};
    for (const f of p.fields) if (!f.readOnly && f.key in edit) payload[f.key] = edit[f.key];
    const res = isNew
      ? await from(p.table).insert({ ...p.defaults, ...p.filter, ...payload } as never)
      : await match(edit).update(payload as never);
    setBusy(false);
    if (res.error) return setErr(dbMessage(res.error));
    setEdit(null); qc.invalidateQueries({ queryKey: ["crud", p.table] });
  }
  async function remove(r: Row) {
    if (!confirm("Delete this record?")) return;
    const { error } = await match(r).delete();
    if (error) setErr(dbMessage(error)); else qc.invalidateQueries({ queryKey: ["crud", p.table] });
  }
  const listFields = p.fields.filter((f) => f.list !== false).slice(0, 7);
  const writable = p.canWrite && !p.readOnly;
  return (
    <section className="mb-8" aria-label={p.title}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">{p.title}</h2>
        {p.searchKey && <input aria-label={`Search ${p.title}`} placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} className="rounded border px-2 py-1 text-sm" />}
        {writable && <button type="button" className="rounded border px-2 py-1 text-sm" onClick={() => { setIsNew(true); setEdit({ ...p.defaults }); setErr(null); }}>Add</button>}
      </div>
      {p.note && <div className="mb-2 text-sm text-muted-foreground">{p.note}</div>}
      {err && !edit && <p role="alert" className="text-sm text-destructive">{err}</p>}
      {edit && (
        <div className="mb-3 rounded border p-3">
          <div className="grid gap-2 md:grid-cols-2">
            {p.fields.filter((f) => !f.readOnly).map((f) => <Input key={f.key} f={f} value={edit[f.key]} onChange={(v) => setEdit({ ...edit, [f.key]: v })} />)}
          </div>
          {!isNew && (
            <p className="mt-2 text-xs text-muted-foreground">Audit (read-only): {AUDIT.filter((a) => a in edit).map((a) => `${a}: ${String(edit[a] ?? "—")}`).join(" · ")}</p>
          )}
          {err && <p role="alert" className="mt-2 text-sm text-destructive">{err}</p>}
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} className="rounded border bg-primary px-3 py-1 text-primary-foreground" onClick={save}>{busy ? "Saving…" : "Save"}</button>
            <button type="button" className="rounded border px-3 py-1" onClick={() => setEdit(null)}>Cancel</button>
          </div>
        </div>
      )}
      {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? <Empty>No records.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-b text-left">{listFields.map((f) => <th key={f.key} className="p-1">{f.label ?? f.key}</th>)}<th /></tr></thead>
            <tbody>{q.data.map((r, i) => (
              <tr key={pk.map((k) => r[k]).join("|") || i} className="border-b align-top">
                {listFields.map((f) => (
                  <td key={f.key} className="p-1">{f.type === "fk" ? <FkLabel f={f} v={r[f.key]} /> : f.type === "bool" ? (r[f.key] ? "yes" : "no") : f.type === "json" ? <code className="text-xs">{JSON.stringify(r[f.key]).slice(0, 60)}</code> : String(r[f.key] ?? "").slice(0, 80)}</td>
                ))}
                <td className="whitespace-nowrap p-1 text-xs">
                  {writable && !p.insertOnly && <button type="button" className="mr-2 underline" onClick={() => { setIsNew(false); setEdit(r); setErr(null); }}>Edit</button>}
                  {writable && p.canDelete && !p.insertOnly && <button type="button" className="mr-2 underline" onClick={() => remove(r)}>Delete</button>}
                  {p.rowActions?.(r)}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}
