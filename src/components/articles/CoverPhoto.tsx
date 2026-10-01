import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { dbMessage } from "@/lib/articles";
import { MIME, RIGHTS, emptyMeta, previewUrl, uploadMedia, type MediaMeta } from "@/lib/media-upload";
import { PendingPhoto } from "./PendingPhoto";

type Media = { id: string; storage_path: string; alt_en: string | null; alt_es: string | null; alt_pt?: string | null; processing_status?: string; original_path?: string | null; credit?: string | null; image_source?: string | null; rights_basis?: string | null };

/** Upload or pick the article's cover photo. Image-rights rules are still enforced by the database at publication. */
export function CoverPhoto({ lang, value, media, onChange, isAdmin = false, isDraft = false }: {
  isAdmin?: boolean; isDraft?: boolean; lang: "en" | "es" | "pt" | "de" | "fr"; value: string; media: Media[] | undefined; onChange: (id: string) => void;
}) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [m, setM] = useState<MediaMeta>(emptyMeta());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const cur = media?.find((x) => x.id === value);
  const altKey = `alt_${lang === "de" || lang === "fr" ? "en" : lang}` as const;

  useEffect(() => { let on = true; setUrl(null); if (cur && cur.processing_status !== "image_processing_pending") previewUrl(cur.storage_path).then((u) => on && setUrl(u)); return () => { on = false; }; }, [cur?.storage_path]); // eslint-disable-line react-hooks/exhaustive-deps

  async function go() {
    setErr(null);
    if (!file) return setErr("Choose a photo.");
    if (!m[altKey].trim()) return setErr("Add the photo description (alt text) in the article's language.");
    if (!m.image_source.trim()) return setErr("Add where the photo came from.");
    setBusy(true);
    try {
      const id = await uploadMedia(file, m);
      await qc.invalidateQueries({ queryKey: ["ref-media"] });
      onChange(id); setFile(null); setM(emptyMeta()); setOpen(false);
    } catch (e) { setErr(dbMessage(e)); }
    setBusy(false);
  }
  const t = (k: keyof MediaMeta, label: string) => (
    <label className="block text-sm">{label}<input value={m[k]} onChange={(e) => setM({ ...m, [k]: e.target.value })} className="block w-full rounded border px-2 py-1" /></label>
  );

  return (
    <section className="mt-3 rounded border p-3" aria-label="Cover photo">
      <h3 className="font-semibold">Cover photo</h3>
      {cur?.processing_status === "image_processing_pending" && <PendingPhoto media={cur as never} canAct={isAdmin && isDraft} />}
      {cur ? (
        <div className="mt-2 flex flex-wrap items-start gap-3">
          {url ? <img src={url} alt={cur[altKey] ?? ""} className="h-32 w-auto rounded border object-cover" /> : <div className="h-32 w-48 rounded border bg-muted" />}
          <div className="text-sm">
            <p>{cur[altKey] || <span className="text-destructive">No description in this language</span>}</p>
            <div className="mt-2 flex gap-2">
              <button type="button" className="rounded border px-2 py-1" onClick={() => setOpen(true)}>Replace</button>
              <button type="button" className="rounded border px-2 py-1" onClick={() => onChange("")}>Remove</button>
            </div>
          </div>
        </div>
      ) : <p className="mt-1 text-sm text-muted-foreground">No cover photo. The topic or site fallback will be used if one is set.</p>}

      <label className="mt-3 block text-sm">Or choose from the library
        <select value={value} onChange={(e) => onChange(e.target.value)} className="block w-full rounded border px-2 py-1">
          <option value="">— none (fallback) —</option>
          {media?.map((x) => <option key={x.id} value={x.id}>{x[altKey] || x.storage_path}</option>)}
        </select>
      </label>

      {!cur && !open && <button type="button" className="mt-3 rounded border px-3 py-1 text-sm" onClick={() => setOpen(true)}>Upload a cover photo</button>}
      {open && (
        <div className="mt-3 rounded border bg-muted/30 p-3">
          <input type="file" accept={MIME.join(",")} aria-label="Cover photo file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <div className="mt-2 grid gap-2 md:grid-cols-2">
            <label className="block text-sm">Rights status *
              <select value={m.rights_status} onChange={(e) => setM({ ...m, rights_status: e.target.value })} className="block w-full rounded border px-2 py-1">
                {RIGHTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            {t("rights_basis", "Rights basis * (license, own photo, press kit terms…)")}
            {t("image_source", "Image source * (where it came from)")}
            {t("credit", "Credit / photographer")}
            {t(altKey, `Description / alt text (${lang.toUpperCase()}) *`)}
            {t(`caption_${lang}` as keyof MediaMeta, `Caption (${lang.toUpperCase()})`)}
          </div>
          {m.rights_status === "rights_not_confirmed" && <p className="mt-2 text-xs text-destructive">A photo with rights not confirmed can be saved, but the article can't be published with it.</p>}
          {err && <p role="alert" className="mt-2 text-sm text-destructive">{err}</p>}
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={go} className="rounded border bg-primary px-3 py-1 text-primary-foreground disabled:opacity-50">{busy ? "Uploading…" : "Upload and set as cover"}</button>
            <button type="button" className="rounded border px-3 py-1" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}
