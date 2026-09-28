import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Crud } from "@/components/admin/Crud";
import { Guard, History, roleIn } from "@/components/admin/access";
import { dbMessage, must } from "@/lib/articles";
import { MIME, RIGHTS, emptyMeta, uploadMedia, type MediaMeta } from "@/lib/media-upload";

export const Route = createFileRoute("/admin/media")({
  component: () => <Guard section="media" title="Media">{(role) => <Media admin={role === "admin"} canEdit={roleIn(role, ["admin", "editor", "author", "commercial"])} />}</Guard>,
});

function Upload() {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [m, setM] = useState<MediaMeta>(emptyMeta());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go() {
    setErr(null);
    if (!file) return setErr("Choose an image.");
    setBusy(true);
    try {
      await uploadMedia(file, m);
      setFile(null); qc.invalidateQueries({ queryKey: ["crud", "media_assets"] });
    } catch (e) { setErr(dbMessage(e)); }
    setBusy(false);
  }
  const t = (k: keyof typeof m, label: string) => <label className="block text-sm">{label}<input value={m[k]} onChange={(e) => setM({ ...m, [k]: e.target.value })} className="block w-full rounded border px-1" /></label>;
  return (
    <div className="mb-6 rounded border p-3">
      <h2 className="font-semibold">Upload</h2>
      <p className="text-xs text-muted-foreground">Only Owned, Licensed or Official press asset — rights confirmed count as a publishable cover (with source, alt text, and credit for licensed/press images). The free-text rights basis alone never qualifies an image. Originals are stored privately. Article (1200w), card (600×400) and social (1200×630) WebP variants are created automatically.</p>
      <input type="file" accept={MIME.join(",")} aria-label="Image file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <div className="grid gap-2 md:grid-cols-2"><label className="block text-sm">Rights status *<select value={m.rights_status} onChange={(e) => setM({ ...m, rights_status: e.target.value })} className="block w-full rounded border px-1">{RIGHTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>{t("image_source", "Image source (where it came from) *")}{t("rights_basis", "Rights basis *")}{t("credit", "Credit")}{t("alt_en", "Alt text (EN)")}{t("alt_es", "Alt text (ES)")}{t("alt_pt", "Alt text (PT)")}{t("caption_en", "Caption (EN)")}{t("caption_es", "Caption (ES)")}{t("caption_pt", "Caption (PT)")}{t("rights_internal_notes", "Internal rights notes")}</div>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      <button type="button" disabled={busy} onClick={go} className="mt-2 rounded border bg-primary px-3 py-1 text-primary-foreground">{busy ? "Uploading…" : "Upload"}</button>
    </div>
  );
}

function SiteFallback() {
  const qc = useQueryClient();
  const s = useQuery({ queryKey: ["settings"], queryFn: () => must(supabase.from("editorial_settings").select("*").maybeSingle()) });
  const media = useQuery({ queryKey: ["ref-media"], queryFn: () => must(supabase.from("media_assets").select("id,storage_path,alt_en").order("created_at", { ascending: false })) });
  const [v, setV] = useState<{ img: string; en: string; es: string; pt: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cur = v ?? { img: s.data?.default_article_image_id ?? "", en: s.data?.fallback_alt_en ?? "", es: s.data?.fallback_alt_es ?? "", pt: (s.data as { fallback_alt_pt?: string | null } | null)?.fallback_alt_pt ?? "" };
  return (
    <div className="mb-6 rounded border p-3">
      <h2 className="font-semibold">Site-wide fallback image (admin)</h2>
      <p className="text-xs text-muted-foreground">Resolution: custom image → topic fallback → site-wide fallback. Fallback alt text is managed here and never implies a photo credit. A fallback only counts if its image has confirmed rights and a recorded source.</p>
      <select aria-label="Fallback image" value={cur.img} onChange={(e) => setV({ ...cur, img: e.target.value })} className="rounded border"><option value="">—</option>{media.data?.map((x) => <option key={x.id} value={x.id}>{x.alt_en || x.storage_path}</option>)}</select>
      <label className="block text-sm">Fallback alt (EN)<input value={cur.en} onChange={(e) => setV({ ...cur, en: e.target.value })} className="block w-full rounded border px-1" /></label>
      <label className="block text-sm">Fallback alt (ES)<input value={cur.es} onChange={(e) => setV({ ...cur, es: e.target.value })} className="block w-full rounded border px-1" /></label>
      <label className="block text-sm">Fallback alt (PT)<input value={cur.pt} onChange={(e) => setV({ ...cur, pt: e.target.value })} className="block w-full rounded border px-1" /></label>
      {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
      <button type="button" className="mt-2 rounded border px-3 py-1" onClick={async () => {
        setErr(null);
        const { error } = await supabase.from("editorial_settings").upsert({ id: true, default_article_image_id: cur.img, fallback_alt_en: cur.en, fallback_alt_es: cur.es, fallback_alt_pt: cur.pt } as never);
        if (error) setErr(dbMessage(error)); qc.invalidateQueries({ queryKey: ["settings"] });
      }}>Save fallback</button>
    </div>
  );
}

function Media({ admin, canEdit }: { admin: boolean; canEdit: boolean }) {
  return (
    <div>
      {canEdit && <Upload />}
      {admin && <SiteFallback />}
      <Crud table="media_assets" title="Media library" orderBy="created_at" ascending={false} searchKey="alt_en" canWrite={canEdit} canDelete={admin}
        fields={[
          { key: "storage_path", type: "text", readOnly: true }, { key: "alt_en", type: "text" }, { key: "alt_es", type: "text" }, { key: "alt_pt", type: "text" }, { key: "credit", type: "text" }, { key: "rights_status", type: "enum", options: RIGHTS.map(([v]) => v), required: true }, { key: "image_source", type: "text" }, { key: "rights_basis", type: "text", required: true },
          { key: "caption_en", type: "text", list: false }, { key: "caption_es", type: "text", list: false }, { key: "caption_pt", type: "text", list: false }, { key: "rights_internal_notes", type: "textarea", list: false },
          { key: "variants", type: "json", readOnly: true, list: false }, { key: "width", type: "number", readOnly: true, list: false }, { key: "height", type: "number", readOnly: true, list: false },
        ]} />
      <History table="media_assets" />
    </div>
  );
}
