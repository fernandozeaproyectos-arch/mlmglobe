import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Payload = z.object({
  source_key: z.string().min(1).max(120),
  items: z.array(z.object({
    title: z.string().min(3).max(500),
    url: z.string().url().max(2000),
    published: z.string().max(60).optional(),
    text: z.string().max(8000).default(""),
  })).min(1).max(50),
});

/** n8n / external ingestion. Creates detections only; it can never create or publish articles. */
export const Route = createFileRoute("/api/public/ingest")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["N8N_INGEST_SECRET"];
        // Disabled until n8n is connected: behave as if the endpoint does not exist.
        if (!secret) return new Response("Not found", { status: 404 });
        const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
        const { createHash, timingSafeEqual } = await import("node:crypto");
        const d = (v: string) => createHash("sha256").update(v).digest();
        if (!token || !timingSafeEqual(d(token), d(secret))) return Response.json({ error: "Unauthorized" }, { status: 401 });
        let body: z.infer<typeof Payload>;
        try { body = Payload.parse(await request.json()); } catch (e) { return Response.json({ error: "Invalid payload", detail: (e as Error).message.slice(0, 500) }, { status: 400 }); }
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { storeDetection } = await import("@/lib/engine/monitor.server");
        const { data: src } = await db.from("watchlist_items").select("id,status").eq("source_key", body.source_key).maybeSingle();
        if (!src) return Response.json({ error: "Unknown source_key" }, { status: 404 });
        if (src.status !== "active") return Response.json({ error: "Source is not active" }, { status: 409 });
        const { data: run } = await db.from("monitoring_runs").insert({ watchlist_item_id: src.id, status: "running" }).select("id").single();
        if (!run) return Response.json({ error: "A run for this source is already in progress" }, { status: 409 });
        const { data: check, error: ce } = await db.from("watch_checks").insert({ watchlist_item_id: src.id, result: "findings", notes: `n8n ingest ${run.id}` } as never).select("id").single();
        const s = { items_found: body.items.length, new_items: 0, duplicates: 0, irrelevant_items: 0, errors: 0 };
        let msg: string | null = ce?.message ?? null;
        if (check) for (const it of body.items) {
          try { const r = await storeDetection(db, src.id, check.id, it, "n8n"); if (r === "new") s.new_items++; else if (r === "duplicate") s.duplicates++; else s.irrelevant_items++; }
          catch (e) { s.errors++; msg = (e as Error).message; }
        }
        const status = !check ? "failed" : s.errors ? "partially_completed" : "completed";
        await db.from("monitoring_runs").update({ ...s, status, error_message: msg, completed_at: new Date().toISOString() }).eq("id", run.id);
        return Response.json({ run_id: run.id, status, ...s }, { status: check ? 200 : 500 });
      },
    },
  },
});
