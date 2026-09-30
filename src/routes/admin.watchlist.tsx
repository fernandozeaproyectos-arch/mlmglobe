import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Constants } from "@/integrations/supabase/types";
import { Crud } from "@/components/admin/Crud";
import { Guard, History } from "@/components/admin/access";
import { Empty, ErrorState, Loading } from "@/components/admin/states";
import { dbMessage, must } from "@/lib/articles";

const E = Constants.public.Enums;
export const Route = createFileRoute("/admin/watchlist")({
  component: () => <Guard section="watchlist" title="Watchlist">{() => <Watchlist />}</Guard>,
});

type Item = { id: string; label: string; url: string; desk: string; owner_profile_id: string | null; next_due_at: string | null; requires_subscription: boolean; blocks_automation: boolean; query_template: string | null; tier: string; kind: string };

function Warnings({ i }: { i: Pick<Item, "requires_subscription" | "blocks_automation"> }) {
  return (
    <>
      {i.requires_subscription && <strong className="ml-2 rounded border border-destructive px-1 text-xs text-destructive">Subscription required</strong>}
      {i.blocks_automation && <strong className="ml-2 rounded border border-destructive px-1 text-xs text-destructive">Automation blocked: check manually</strong>}
    </>
  );
}

function CheckForm({ item, onDone }: { item: Item; onDone: () => void }) {
  const [result, setResult] = useState<"findings" | "no_findings" | "error">("no_findings");
  const [notes, setNotes] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const [signals, setSignals] = useState([{ headline: "", url: "", summary: "", priority: "routine", requires_legal_review: false }]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true); setErr(null);
    // One transaction: the check row, its signals and the item's last_checked_at (database-enforced consistency).
    const { error } = await (supabase.rpc as unknown as (n: string, a: object) => PromiseLike<{ error: unknown }>)("record_watch_check", {
      p_item_id: item.id, p_result: result, p_notes: notes || null, p_error_message: result === "error" ? errMsg : null,
      p_signals: result === "findings" ? signals.filter((s) => s.headline.trim()) : [],
    });
    setBusy(false);
    if (error) setErr(dbMessage(error)); else onDone();
  }
  return (
    <div className="mt-2 rounded border p-3 text-sm">
      <p className="font-semibold">Record a check (immutable once saved). No external site is fetched.</p>
      <fieldset className="my-2">{(["findings", "no_findings", "error"] as const).map((r) => <label key={r} className="mr-3"><input type="radio" checked={result === r} onChange={() => setResult(r)} /> {r}</label>)}</fieldset>
      {result === "error" && <label className="block">Error message *<input value={errMsg} onChange={(e) => setErrMsg(e.target.value)} className="block w-full rounded border px-2 py-1" /></label>}
      {result === "findings" && signals.map((s, i) => (
        <div key={i} className="mb-2 grid gap-1 rounded border p-2 md:grid-cols-2">
          <label>Headline *<input value={s.headline} onChange={(e) => setSignals(signals.map((x, j) => j === i ? { ...x, headline: e.target.value } : x))} className="block w-full rounded border px-1" /></label>
          <label>URL<input value={s.url} onChange={(e) => setSignals(signals.map((x, j) => j === i ? { ...x, url: e.target.value } : x))} className="block w-full rounded border px-1" /></label>
          <label>Summary<input value={s.summary} onChange={(e) => setSignals(signals.map((x, j) => j === i ? { ...x, summary: e.target.value } : x))} className="block w-full rounded border px-1" /></label>
          <label>Priority <select value={s.priority} onChange={(e) => setSignals(signals.map((x, j) => j === i ? { ...x, priority: e.target.value } : x))} className="rounded border">{E.signal_priority.map((p) => <option key={p}>{p}</option>)}</select></label>
          <label><input type="checkbox" checked={s.requires_legal_review} onChange={(e) => setSignals(signals.map((x, j) => j === i ? { ...x, requires_legal_review: e.target.checked } : x))} /> Requires legal review</label>
        </div>
      ))}
      {result === "findings" && <button type="button" className="text-xs underline" onClick={() => setSignals([...signals, { headline: "", url: "", summary: "", priority: "routine", requires_legal_review: false }])}>Add another signal</button>}
      <label className="block">Notes<textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="block w-full rounded border px-2 py-1" rows={2} /></label>
      {err && <p role="alert" className="text-destructive">{err}</p>}
      <button type="button" disabled={busy} onClick={submit} className="mt-2 rounded border bg-primary px-3 py-1 text-primary-foreground">Save check</button>
    </div>
  );
}

function CompanySearch({ item }: { item: Item }) {
  const [co, setCo] = useState("");
  const companies = useQuery({ queryKey: ["co-names"], queryFn: () => must(supabase.from("companies").select("id,legal_name,trade_name").order("legal_name")) });
  const c = companies.data?.find((x) => x.id === co);
  const href = c && item.query_template ? item.query_template.replace("{query}", encodeURIComponent(c.trade_name || c.legal_name || "")) : null;
  return (
    <span className="ml-2 text-xs">
      <select aria-label="Company to search" value={co} onChange={(e) => setCo(e.target.value)} className="rounded border"><option value="">Search for company…</option>{companies.data?.map((x) => <option key={x.id} value={x.id}>{x.trade_name || x.legal_name}</option>)}</select>
      {href && <a href={href} target="_blank" rel="noopener noreferrer" className="ml-1 underline">Open search</a>}
    </span>
  );
}

function DueToday() {
  const qc = useQueryClient();
  const [open, setOpen] = useState<string | null>(null);
  const end = new Date(); end.setHours(23, 59, 59, 999);
  const q = useQuery({
    queryKey: ["due-today"],
    queryFn: async () => {
      const [items, profiles] = await Promise.all([
        must(supabase.from("watchlist_items").select("id,label,url,desk,owner_profile_id,next_due_at,requires_subscription,blocks_automation,query_template,tier,kind").lte("next_due_at", end.toISOString()).order("next_due_at")),
        must(supabase.from("profiles").select("id,full_name")),
      ]);
      return { items: items as Item[], names: new Map(profiles.map((p) => [p.id, p.full_name ?? p.id.slice(0, 8)])) };
    },
  });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} />;
  if (!q.data?.items.length) return <Empty>Nothing is due today.</Empty>;
  const byDesk = new Map<string, Map<string, Item[]>>();
  for (const i of q.data.items) {
    const d = byDesk.get(i.desk) ?? new Map(); byDesk.set(i.desk, d);
    const o = i.owner_profile_id ? q.data.names.get(i.owner_profile_id) ?? "unknown owner" : "unassigned";
    d.set(o, [...(d.get(o) ?? []), i]);
  }
  return (
    <div>{[...byDesk].map(([desk, owners]) => (
      <div key={desk} className="mb-3">
        <h3 className="font-semibold">Desk: {desk}</h3>
        {[...owners].map(([owner, items]) => (
          <div key={owner} className="ml-3">
            <h4 className="text-sm font-semibold">Owner: {owner}</h4>
            <ul className="text-sm">{items.map((i) => (
              <li key={i.id} className="border-b py-1">
                <a href={i.url} target="_blank" rel="noopener noreferrer" className="underline">{i.label}</a> <span className="text-xs">({i.kind}, {i.tier}, due {new Date(i.next_due_at!).toLocaleString()})</span>
                <Warnings i={i} />
                {i.query_template && <CompanySearch item={i} />}
                <button type="button" className="ml-2 text-xs underline" onClick={() => setOpen(open === i.id ? null : i.id)}>Check</button>
                {open === i.id && <CheckForm item={i} onDone={() => { setOpen(null); qc.invalidateQueries(); }} />}
              </li>
            ))}</ul>
          </div>
        ))}
      </div>
    ))}</div>
  );
}

function Watchlist() {
  const qc = useQueryClient();
  const [checkItem, setCheckItem] = useState<Item | null>(null);
  return (
    <div>
      <h2 className="mb-2 text-lg font-semibold">Due today</h2>
      <DueToday />
      {checkItem && <CheckForm item={checkItem} onDone={() => { setCheckItem(null); qc.invalidateQueries(); }} />}
      <Crud table="watchlist_items" title="All watchlist items" orderBy="source_key" searchKey="label" canWrite canDelete
        note="Unverified items stay paused. Changing a URL resets verification. Subscription and automation flags are shown as warnings."
        defaults={{ status: "paused", verification_status: "unverified", is_competitor: false, requires_subscription: false, blocks_automation: false }}
        rowActions={(r) => (
          <>
            <Warnings i={r as unknown as Item} />
            <button type="button" className="ml-2 underline" onClick={() => setCheckItem(r as unknown as Item)}>Check</button>
          </>
        )}
        fields={[
          { key: "source_key", type: "text", required: true }, { key: "label", type: "text", required: true },
          { key: "kind", type: "enum", options: E.watch_kind, required: true }, { key: "tier", type: "enum", options: E.source_tier, required: true },
          { key: "status", type: "enum", options: E.watch_status }, { key: "verification_status", type: "enum", options: E.source_verification_status },
          { key: "desk", type: "enum", options: E.editorial_desk, required: true },
          { key: "url", type: "text", required: true, list: false }, { key: "query_template", type: "text", list: false, help: "Must contain {query} once." },
          { key: "source_type_on_conversion", type: "enum", options: E.source_type, required: true, list: false },
          { key: "company_id", type: "fk", fk: { table: "companies", label: "legal_name" }, list: false },
          { key: "country_id", type: "fk", fk: { table: "countries", label: "name_en" }, list: false },
          { key: "source_language", type: "text", required: true, list: false }, { key: "cadence", type: "enum", options: E.watch_cadence, required: true, list: false },
          { key: "owner_profile_id", type: "fk", fk: { table: "profiles", label: "full_name" }, list: false },
          { key: "is_competitor", type: "bool", list: false }, { key: "requires_subscription", type: "bool", list: false }, { key: "blocks_automation", type: "bool", list: false },
          { key: "notes", type: "textarea", list: false },
          { key: "last_checked_at", type: "datetime", readOnly: true, list: false }, { key: "next_due_at", type: "datetime", readOnly: true, list: false },
        ]} />
      <Crud table="watch_checks" title="Check history (immutable)" orderBy="checked_at" ascending={false} canWrite={false}
        fields={[{ key: "checked_at", type: "datetime" }, { key: "watchlist_item_id", type: "fk", fk: { table: "watchlist_items", label: "label" } }, { key: "result", type: "text" }, { key: "notes", type: "text" }, { key: "error_message", type: "text" }]} />
      <History table="watchlist_items" />
    </div>
  );
}
