// TEMPORARY production validation endpoint for the editorial importer (admin bearer only). Remove after validation.
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

export const Route = createFileRoute("/api/editorial-import-check")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return new Response("Unauthorized", { status: 401 });
        const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
        const user = createClient(process.env["SUPABASE_URL"]!, key, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { Authorization: `Bearer ${token}` } },
        });
        const { data: u } = await user.auth.getUser(token);
        if (!u?.user) return new Response("Unauthorized", { status: 401 });
        const { data: prof } = await user.from("profiles").select("role,active").eq("id", u.user.id).maybeSingle();
        if (!prof?.active || prof.role !== "admin") return new Response("Forbidden", { status: 403 });
        const body = (await request.json()) as { action: string; manifest?: unknown; batchId?: string };
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const m = await import("@/lib/imports/editorial-images.server");
        try {
          const r = body.action === "import" ? await m.runEditorialImport(supabaseAdmin, body.manifest)
            : body.action === "rollback" ? await m.rollbackEditorialImport(supabaseAdmin, String(body.batchId))
            : { photon: typeof m.makeVariants === "function" };
          return Response.json(r);
        } catch (e) { return Response.json({ error: (e as Error).message }, { status: 500 }); }
      },
    },
  },
});
