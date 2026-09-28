import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { runAutoChecks } from "@/lib/engine/engine.functions";

/** Editor/admin: runs the existing automatic checks on this draft. Never publishes. */
export function AutoChecks({ id }: { id: string }) {
  const run = useServerFn(runAutoChecks);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ reasons: string[]; blockers: string[]; state: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setErr(null); setRes(null);
    try { setRes(await run({ data: { articleId: id } })); await qc.invalidateQueries(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="mt-3 text-sm">
      <button type="button" disabled={busy} onClick={go} className="rounded border px-3 py-1.5 disabled:opacity-50">
        {busy ? "Running automatic checks…" : "Run automatic checks"}
      </button>
      {err && <p role="alert" className="mt-2 text-destructive">{err}</p>}
      {res && (
        <div role="status" className="mt-2">
          <p>State: {res.state}. The article was not published.</p>
          {res.reasons.length > 0 && <div>Automatic check problems:<ul className="list-disc pl-5">{res.reasons.map((r) => <li key={r}>{r}</li>)}</ul></div>}
          <p>{res.blockers.length ? `Remaining blockers: ${res.blockers.join(", ")}` : "No publication blockers remain."}</p>
        </div>
      )}
    </div>
  );
}
