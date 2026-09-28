import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loadSettings, publicDb } from "./db.server";

/**
 * Public form submissions. Validation, honeypot, a minimum fill time and rate limits run on the server;
 * records are written with the server-only privileged client and can never be read back by the public.
 * Every outcome returns the same generic response so nothing about existing records leaks.
 */
const GENERIC = { ok: true as const };
const REJECT = { ok: false as const };
const MIN_FILL_MS = 2500;

const base = {
  lang: z.enum(["en", "es", "pt"]),
  sourcePath: z.string().max(300).regex(/^\/[A-Za-z0-9/_\-.]*$/),
  hp: z.string().max(0), // honeypot must stay empty
  startedAt: z.number().int(),
  consent: z.literal(true),
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

function tooFast(startedAt: number) {
  const d = Date.now() - startedAt;
  return d < MIN_FILL_MS || d > 1000 * 60 * 60 * 6;
}

export const submitNewsletter = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ ...base, email: z.string().trim().toLowerCase().email().max(254) }).safeParse(d))
  .handler(async ({ data: parsed }) => {
    if (!parsed.success) return REJECT;
    const d = parsed.data;
    const settings = await loadSettings(publicDb());
    if (!settings.forms_enabled || !settings.privacy_consent_version) return REJECT;
    if (tooFast(d.startedAt)) return GENERIC; // automated: silently drop
    const db = await admin();
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { count } = await db.from("newsletter_subscriptions").select("id", { count: "exact", head: true }).gte("created_at", since);
    if ((count ?? 0) >= 60) return REJECT; // global rate limit
    const { error } = await db.from("newsletter_subscriptions").insert({
      email_normalized: d.email, edition_language: d.lang, consent_at: new Date().toISOString(),
      consent_text_version: settings.privacy_consent_version, source_path: d.sourcePath,
    });
    // Duplicate live subscriptions hit the unique index; respond identically.
    if (error && error.code !== "23505") return REJECT;
    return GENERIC;
  });

export const submitInquiry = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({
    ...base,
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().email().max(254),
    organization: z.string().trim().min(2).max(160),
    website: z.string().trim().max(300).url().regex(/^https?:\/\//).optional().or(z.literal("")),
    countryIso: z.string().regex(/^[A-Z]{2}$/).optional().or(z.literal("")),
    interest: z.enum(["sponsored_article", "sponsored_interview", "press_release_distribution", "company_profile", "event_coverage"]),
    message: z.string().trim().min(10).max(4000),
  }).safeParse(d))
  .handler(async ({ data: parsed }) => {
    if (!parsed.success) return REJECT;
    const d = parsed.data;
    const settings = await loadSettings(publicDb());
    if (!settings.forms_enabled || !settings.privacy_consent_version) return REJECT;
    if (tooFast(d.startedAt)) return GENERIC;
    const db = await admin();
    const hour = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const [{ count: mine }, { count: all }] = await Promise.all([
      db.from("partner_inquiries").select("id", { count: "exact", head: true }).eq("work_email", d.email).gte("created_at", hour),
      db.from("partner_inquiries").select("id", { count: "exact", head: true }).gte("created_at", new Date(Date.now() - 10 * 60 * 1000).toISOString()),
    ]);
    if ((mine ?? 0) >= 3 || (all ?? 0) >= 30) return REJECT;
    let countryId: string | null = null;
    if (d.countryIso) {
      const { data: c } = await db.from("countries").select("id").eq("iso_code", d.countryIso).maybeSingle();
      countryId = c?.id ?? null;
    }
    const { error } = await db.from("partner_inquiries").insert({
      full_name: d.name, work_email: d.email, organization: d.organization, website: d.website || null, country_id: countryId,
      interest: d.interest, message: d.message, inquiry_language: d.lang, source_path: d.sourcePath,
      consent_at: new Date().toISOString(), privacy_version: settings.privacy_consent_version,
    });
    return error ? REJECT : GENERIC;
  });
