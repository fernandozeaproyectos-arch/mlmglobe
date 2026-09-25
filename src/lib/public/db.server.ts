import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getRequest } from "@tanstack/react-start/server";

/** Anonymous (publishable-key) client: every public read goes through RLS and the approved public views. */
export function publicDb(): SupabaseClient {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Public data configuration missing");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

export function requestOrigin(): string {
  const req = getRequest();
  const url = new URL(req.url);
  const sandboxHost = url.hostname === "localhost" ? req.headers.get("x-forwarded-host") : null;
  return sandboxHost ? `https://${sandboxHost}` : url.origin;
}

export type PublicSettings = {
  production_origin: string | null; descriptor_en: string; descriptor_es: string; wordmark_text: string;
  logo_url: string | null; favicon_url: string | null; social_image_url: string | null;
  contact_editorial: string | null; contact_corrections: string | null; contact_partnerships: string | null;
  social_links: { label: string; url: string }[]; privacy_consent_version: string | null; forms_enabled: boolean;
};

export async function loadSettings(db = publicDb()): Promise<PublicSettings> {
  const { data, error } = await db.from("public_site_settings").select("*").maybeSingle();
  if (error) throw new Error("settings unavailable");
  const s = (data ?? {}) as Partial<PublicSettings>;
  return {
    production_origin: s.production_origin ?? null,
    descriptor_en: s.descriptor_en ?? "Direct Selling News & Intelligence",
    descriptor_es: s.descriptor_es ?? "Noticias e inteligencia de venta directa",
    wordmark_text: s.wordmark_text ?? "MLM GLOBE",
    logo_url: s.logo_url ?? null, favicon_url: s.favicon_url ?? null, social_image_url: s.social_image_url ?? null,
    contact_editorial: s.contact_editorial ?? null, contact_corrections: s.contact_corrections ?? null,
    contact_partnerships: s.contact_partnerships ?? null,
    social_links: Array.isArray(s.social_links) ? (s.social_links as PublicSettings["social_links"]) : [],
    privacy_consent_version: s.privacy_consent_version ?? null, forms_enabled: !!s.forms_enabled,
  };
}

/** Configured production origin wins; otherwise the real request origin (never a placeholder). */
export async function siteOrigin(settings?: PublicSettings) {
  const s = settings ?? (await loadSettings());
  return s.production_origin ?? requestOrigin();
}

/** Escapes LIKE wildcards and bounds the query. */
export function cleanQuery(q: string) {
  return q.normalize("NFKC").replace(/[\u0000-\u001f]/g, " ").replace(/[%_\\,()*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}
