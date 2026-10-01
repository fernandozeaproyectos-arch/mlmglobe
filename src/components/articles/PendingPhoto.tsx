import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { dbMessage } from "@/lib/articles";
import { originalUrl, preparePendingMedia } from "@/lib/media-upload";

type Pending = { id: string; original_path: string | null; credit: string | null; image_source: string | null; rights_basis: string | null; alt_en: string | null; alt_es: string | null; alt_pt?: string | null };

/** Imported photo still waiting for its sizes and rights confirmation (admin-only action, draft articles only). */
export function PendingPhoto({ media, canAct }: { media: Pending; canAct: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open && media.original_path) originalUrl(media.original_path).then(setUrl); }, [open, media.original_path]);
  const [photographer, provider] = (media.credit ?? "").split(" / ");
  const [license, licenseUrl] = (media.rights_basis ?? "").split(" — ");

  async function go() {
    setErr(null); setBusy(true);
    try {
      await preparePendingMedia(media.id, media.original_path!, note);
      await qc.invalidateQueries({ queryKey: ["ref-media"] });
      await qc.invalidateQueries({ queryKey: ["article"] });
      setOpen(false);
    } catch (e) { setErr(dbMessage(e)); }
    setBusy(false);
  }

  return (
    <div className="mt-2 rounded border border-destructive p-2 text-sm" role="status">
      <p className="font-semibold">Image processing pending</p>
      <p className="text-muted-foreground">This imported photo has no web sizes yet and its rights are not confirmed. It blocks publication.</p>
      {canAct && !open && <button type="button" className="mt-2 rounded border px-2 py-1" onClick={() => setOpen(true)}>Prepare image and confirm rights</button>}
      {canAct && open && (
        <div className="mt-2 space-y-1">
          {url ? <img src={url} alt={media.alt_en ?? ""} className="h-40 w-auto rounded border object-contain" /> : <div className="h-40 w-56 rounded border bg-muted" />}
          <p>Photographer: {photographer || "—"}</p>
          <p>Provider: {provider?.split(" ")[0] || "—"}</p>
          <p>Photo page: {media.image_source ? <a className="underline" href={media.image_source} target="_blank" rel="noreferrer">{media.image_source}</a> : "—"}</p>
          <p>License: {license || "—"} {licenseUrl && <a className="underline" href={licenseUrl.split(" ")[0]} target="_blank" rel="noreferrer">{licenseUrl.split(" ")[0]}</a>}</p>
          <p>Alt EN: {media.alt_en || "—"}</p><p>Alt ES: {media.alt_es || "—"}</p><p>Alt PT: {media.alt_pt || "—"}</p>
          <p className="text-destructive">By confirming, you, as admin, editorially confirm the right to use this photo under the license above. The three web sizes are made once and shared by every language version.</p>
          <label className="block">Confirmation note (min. 15 characters)
            <textarea value={note} onChange={(e) => setNote(e.target.value)} className="block w-full rounded border px-2 py-1" /></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> I reviewed the photographer, provider, page and license.</label>
          {err && <p role="alert" className="text-destructive">{err}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={busy || !ok || note.trim().length < 15} className="rounded border px-2 py-1 disabled:opacity-50" onClick={go}>{busy ? "Preparing…" : "Confirm"}</button>
            <button type="button" className="rounded border px-2 py-1" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
