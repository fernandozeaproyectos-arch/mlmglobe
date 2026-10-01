import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Profile } from "@/lib/admin-access";
import { ErrorState, Loading } from "@/components/admin/states";
import {
  FORMATS, PARTNER_TYPES, canPublish, dbMessage, must, sanitizeBody, slugify,
  type Format, type Nature, type PartnerType,
} from "@/lib/articles";
import { ArticlePanels, loadArticleBundle } from "./ArticlePanels";
import { CoverPhoto } from "./CoverPhoto";
import { AutoChecks } from "./AutoChecks";

export function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-6 rounded border p-4" aria-label={title}>
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function RichText({ initial, onChange, label }: { initial: string; onChange: (h: string) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current) ref.current.innerHTML = initial; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const cmd = (c: string, v?: string) => { document.execCommand(c, false, v); onChange(ref.current?.innerHTML ?? ""); ref.current?.focus(); };
  return (
    <div>
      <div role="toolbar" aria-label={`${label} formatting`} className="mb-1 flex flex-wrap gap-1 text-sm">
        <button type="button" className="rounded border px-2" onClick={() => cmd("bold")}>Bold</button>
        <button type="button" className="rounded border px-2" onClick={() => cmd("italic")}>Italic</button>
        <button type="button" className="rounded border px-2" onClick={() => cmd("formatBlock", "h2")}>Heading</button>
        <button type="button" className="rounded border px-2" onClick={() => cmd("formatBlock", "p")}>Paragraph</button>
        <button type="button" className="rounded border px-2" onClick={() => cmd("formatBlock", "blockquote")}>Quote</button>
        <button type="button" className="rounded border px-2" onClick={() => cmd("insertUnorderedList")}>List</button>
        <button type="button" className="rounded border px-2" onClick={() => cmd("insertOrderedList")}>Numbered</button>
        <button type="button" className="rounded border px-2" onClick={() => { const u = prompt("Link URL (https://…)"); if (u) cmd("createLink", u); }}>Link</button>
      </div>
      <div ref={ref} role="textbox" aria-multiline="true" aria-label={label} contentEditable suppressContentEditableWarning
        onInput={() => onChange(ref.current?.innerHTML ?? "")} className="min-h-48 rounded border p-2" />
    </div>
  );
}

type Form = {
  article_language: "en" | "es" | "pt" | "de" | "fr"; title: string; slug: string; slugTouched: boolean; dek: string; body_html: string;
  format: Format | ""; nature: Nature | null; partner_type: PartnerType | null; author_id: string;
  featured_image_id: string; scheduled_for: string;
};

export function ArticleEditor({ id, profile }: { id: string | null; profile: Profile }) {
  const role = profile.role;
  const qc = useQueryClient();
  const nav = useNavigate();
  const bundle = useQuery({ queryKey: ["article", id], queryFn: () => loadArticleBundle(id!), enabled: !!id });
  const authors = useQuery({ queryKey: ["ref-authors"], queryFn: () => must(supabase.from("authors").select("id,display_name,active,profile_id").eq("active", true).order("display_name")) });
  const media = useQuery({ queryKey: ["ref-media"], queryFn: () => must(supabase.from("media_assets").select("id,storage_path,alt_en,alt_es,alt_pt,processing_status,original_path,credit,image_source,rights_basis").order("created_at", { ascending: false }).limit(200)) });
  const [f, setF] = useState<Form | null>(id ? null : {
    article_language: "en", title: "", slug: "", slugTouched: false, dek: "", body_html: "", format: "",
    nature: role === "commercial" ? "partner" : null, partner_type: null, author_id: "", featured_image_id: "", scheduled_for: "",
  });
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const a = bundle.data?.article;
  useEffect(() => {
    if (a && !f) setF({
      article_language: a.article_language, title: a.title, slug: a.slug, slugTouched: true, dek: a.dek ?? "", body_html: a.body_html,
      format: a.format, nature: a.nature, partner_type: a.partner_type, author_id: a.author_id,
      featured_image_id: a.featured_image_id ?? "", scheduled_for: a.scheduled_for ? a.scheduled_for.slice(0, 16) : "",
    });
  }, [a, f]);
  // Default an author-role user to their own author record.
  useEffect(() => {
    if (!id && f && !f.author_id && authors.data) {
      const mine = authors.data.find((x) => x.profile_id === profile.id);
      if (mine) setF({ ...f, author_id: mine.id });
    }
  }, [authors.data, id, f, profile.id]);

  if (id && bundle.isLoading) return <Loading label="Loading article…" />;
  if (id && bundle.error) return <ErrorState error={bundle.error} />;
  if (id && !a) return <ErrorState error={new Error("Article not found or not readable with your role.")} />;
  if (!f) return <Loading />;

  const set = (p: Partial<Form>) => setF({ ...f, ...p });
  const natureLocked = !!id && (role === "translator" || role === "commercial");
  const isRelease = f.nature === "partner" && f.partner_type === "press_release_distribution";
  const formatDisabled = (x: Format) => (x === "release" ? !isRelease : isRelease);

  async function save() {
    setErr(null); setOk(null);
    if (!f!.nature) return setErr("Choose a nature (editorial or partner). There is no default.");
    if (!f!.format) return setErr("Choose a format.");
    if (!f!.author_id) return setErr("Choose an author.");
    setBusy(true);
    const row = {
      title: f!.title, slug: f!.slug, dek: f!.dek.trim() || null, body_html: sanitizeBody(f!.body_html),
      format: f!.format as Format, nature: f!.nature, partner_type: f!.nature === "partner" ? f!.partner_type : null,
      author_id: f!.author_id, featured_image_id: f!.featured_image_id || null,
      scheduled_for: f!.scheduled_for ? new Date(f!.scheduled_for).toISOString() : null,
    };
    try {
      if (!id) {
        const created = await must(supabase.from("articles").insert({ ...row, article_language: f!.article_language }).select("id").single());
        await nav({ to: "/admin/articles/$id", params: { id: created!.id } });
      } else {
        await must(supabase.from("articles").update(row).eq("id", id));
        setOk("Saved.");
        qc.invalidateQueries({ queryKey: ["article", id] });
      }
    } catch (e) { setErr(dbMessage(e)); }
    setBusy(false);
  }

  const mediaItem = media.data?.find((m) => m.id === f.featured_image_id);
  const altMissing = mediaItem && !(f.article_language === "en" ? mediaItem.alt_en : mediaItem.alt_es)?.trim();

  return (
    <div>
      <h1 className="mb-1 text-2xl font-semibold">{id ? "Edit article" : "New article"}</h1>
      {a && <p className="mb-4 text-sm">State: <strong>{a.state}</strong> · Risk: <strong>{a.editorial_risk}</strong> · Nature: <strong>{a.nature}</strong></p>}
      <Box title="Article">
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-sm">Language
            <select disabled={!!id} value={f.article_language} onChange={(e) => set({ article_language: e.target.value as "en" | "es" | "pt" | "de" | "fr" })} className="block w-full rounded border px-2 py-1">
              <option value="en">English</option><option value="es">Spanish</option><option value="pt">Portuguese</option><option value="de">German</option><option value="fr">French</option>
            </select>
          </label>
          <label className="block text-sm">Author
            <select value={f.author_id} onChange={(e) => set({ author_id: e.target.value })} className="block w-full rounded border px-2 py-1">
              <option value="">— choose —</option>
              {authors.data?.map((x) => <option key={x.id} value={x.id}>{x.display_name}</option>)}
            </select>
          </label>
        </div>
        <label className="mt-3 block text-sm">Title
          <input value={f.title} onChange={(e) => set({ title: e.target.value, slug: f.slugTouched ? f.slug : slugify(e.target.value) })} className="block w-full rounded border px-2 py-1" />
        </label>
        <label className="mt-3 block text-sm">Slug (generated, editable)
          <input value={f.slug} onChange={(e) => set({ slug: slugify(e.target.value), slugTouched: true })} className="block w-full rounded border px-2 py-1" />
        </label>
        <label className="mt-3 block text-sm">Dek (optional)
          <textarea value={f.dek} onChange={(e) => set({ dek: e.target.value })} className="block w-full rounded border px-2 py-1" rows={2} />
        </label>
        <div className="mt-3 text-sm">Body (sanitized on save)
          <RichText key={id ?? "new"} label="Body" initial={f.body_html} onChange={(h) => set({ body_html: h })} />
        </div>
        <fieldset className="mt-3 text-sm">
          <legend>Nature (required, no default)</legend>
          {(["editorial", "partner"] as Nature[]).map((n) => (
            <label key={n} className="mr-4">
              <input type="radio" name="nature" checked={f.nature === n} disabled={natureLocked || (role === "commercial" && n === "editorial")}
                onChange={() => set({ nature: n, partner_type: n === "partner" ? f.partner_type : null, format: n === "editorial" && f.format === "release" ? "" : f.format })} /> {n}
            </label>
          ))}
          {natureLocked && <p className="text-muted-foreground">Your role cannot change nature.</p>}
        </fieldset>
        {f.nature === "partner" && (
          <label className="mt-3 block text-sm">Partner type
            <select value={f.partner_type ?? ""} onChange={(e) => {
              const pt = (e.target.value || null) as PartnerType | null;
              set({ partner_type: pt, format: pt === "press_release_distribution" ? "release" : f.format === "release" ? "" : f.format });
            }} className="block w-full rounded border px-2 py-1">
              <option value="">— choose —</option>
              {PARTNER_TYPES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
        )}
        <label className="mt-3 block text-sm">Format
          <select value={f.format} onChange={(e) => set({ format: e.target.value as Format })} className="block w-full rounded border px-2 py-1">
            <option value="">— choose —</option>
            {FORMATS.map((x) => <option key={x} value={x} disabled={formatDisabled(x)}>{x}{x === "release" ? " (partner press-release distribution only)" : ""}</option>)}
          </select>
        </label>
        {f.format === "analysis" && <p className="mt-3 text-xs text-muted-foreground">Analysis articles require a custom cover photo with alt text.</p>}
        <CoverPhoto isAdmin={role === "admin"} isDraft={!a || a.state === "draft"} lang={f.article_language} value={f.featured_image_id} media={media.data as never} onChange={(v) => set({ featured_image_id: v })} />
        {altMissing && <p className="text-sm text-destructive">This image has no alt text in the article language.</p>}
        {id && <p className="mt-1 text-xs text-muted-foreground">Click Save to keep the cover photo change.</p>}
        <label className="mt-3 block text-sm">Scheduled for
          <input type="datetime-local" value={f.scheduled_for} onChange={(e) => set({ scheduled_for: e.target.value })} className="block rounded border px-2 py-1" />
        </label>
        {err && <p role="alert" className="mt-3 text-sm text-destructive">{err}</p>}
        {ok && <p role="status" className="mt-3 text-sm">{ok}</p>}
        <button type="button" disabled={busy} onClick={save} className="mt-3 rounded border bg-primary px-3 py-1.5 text-primary-foreground disabled:opacity-50">
          {busy ? "Saving…" : id ? "Save" : "Create draft"}
        </button>
        {!canPublish(role) && <p className="mt-2 text-xs text-muted-foreground">Your role can move articles up to in review; publication is reserved to editors and admins.</p>}
        {id && canPublish(role) && a && a.state !== "published" && a.state !== "retired" && <AutoChecks id={id} />}
      </Box>
      {id && bundle.data && <ArticlePanels id={id} role={role} bundle={bundle.data} form={f} imageMissing={!f.featured_image_id} />}
    </div>
  );
}
