import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function requireAdmin(sb: any, uid: string) {
  const { data } = await sb.from("profiles").select("role,active").eq("id", uid).maybeSingle();
  if (!data?.active || data.role !== "admin") throw new Error("Only admins can run editorial batch imports.");
}

/** Admin-only: image download step + import_editorial_batch (always draft_only). */
export const importEditorialBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ manifest: z.record(z.string(), z.unknown()) }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runEditorialImport } = await import("./editorial-images.server");
    return JSON.parse(JSON.stringify(await runEditorialImport(supabaseAdmin, data.manifest)));
  });

/** Admin-only: rollback_editorial_batch plus removal of files the batch created. */
export const rollbackEditorialBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ batchId: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { rollbackEditorialImport } = await import("./editorial-images.server");
    return JSON.parse(JSON.stringify(await rollbackEditorialImport(supabaseAdmin, data.batchId)));
  });
